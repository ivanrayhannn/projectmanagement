import { existsSync } from 'node:fs'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { eq } from 'drizzle-orm'
import { NextRequest } from 'next/server'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { activityLogs, attachments, projects, tasks, users } from '../../../../../db/schema'
import { demoDatabase, testDatabaseUrl } from '../../../../../test/database'
import { addPerson } from '../../../../../test/people'

const PDF = [0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x37, 0x0a]
const url = (taskId: string) => `http://localhost/api/tasks/${taskId}/attachments`
const json = async (response: Response) => ({ status: response.status, body: await response.json() })

const upload = async (taskId: string, file: File | null, uploadedBy?: string) => {
  const { POST } = await import('./route')
  const form = new FormData()
  if (file) form.set('file', file)
  if (uploadedBy) form.set('uploadedBy', uploadedBy)
  return json(await POST(new NextRequest(url(taskId), { method: 'POST', body: form }), { params: Promise.resolve({ taskId }) }))
}
let reader = crypto.randomUUID()
const list = async (taskId: string) => {
  const { GET } = await import('./route')
  return json(await GET(new NextRequest(`${url(taskId)}?viewedBy=${reader}`), { params: Promise.resolve({ taskId }) }))
}
const download = async (taskId: string, attachmentId: string, as = reader) => {
  const { GET } = await import('./[attachmentId]/route')
  return GET(new NextRequest(`${url(taskId)}/${attachmentId}?viewedBy=${as}`), { params: Promise.resolve({ taskId, attachmentId }) })
}
const remove = async (taskId: string, attachmentId: string, changedBy: string) => {
  const { DELETE } = await import('./[attachmentId]/route')
  return json(await DELETE(new NextRequest(`${url(taskId)}/${attachmentId}?changedBy=${changedBy}`, { method: 'DELETE' }), { params: Promise.resolve({ taskId, attachmentId }) }))
}
const file = (name: string, bytes: number[] | Uint8Array, type = 'application/octet-stream') => new File([new Uint8Array(bytes)], name, { type })

describe('attachment routes: ids', () => {
  it('answers 404 for ids that are not UUIDs', async () => {
    expect((await list('TSK-212')).status).toBe(404)
  })
})

describe.skipIf(!testDatabaseUrl)('attachments of an issue', () => {
  let handle: Awaited<ReturnType<typeof demoDatabase>>
  let root: string
  let task: string
  let rangga: string
  let viewer: string
  beforeAll(async () => {
    handle = await demoDatabase()
    process.env.DATABASE_URL = testDatabaseUrl
    root = await mkdtemp(join(tmpdir(), 'dxhub-uploads-'))
    process.env.UPLOAD_DIR = root
    const [crm] = await handle.db.select({ id: projects.id }).from(projects).where(eq(projects.code, 'CRM-P2'))
    ;[{ id: rangga }] = await handle.db.select({ id: users.id }).from(users).where(eq(users.name, 'Rangga Aditama'))
    viewer = await addPerson(handle.db, 'Vina Viewer', 'viewer')
    reader = rangga
    ;[{ id: task }] = await handle.db.insert(tasks).values({ code: 'TSK-212', projectId: crm.id, title: 'Lead capture form' }).returning({ id: tasks.id })
  })
  afterAll(async () => {
    await handle?.pool.end()
    if (root) await rm(root, { recursive: true, force: true })
    delete process.env.UPLOAD_DIR
  })

  let scope: string

  it('stores a PDF, with the type taken from its extension, and lists it', async () => {
    const { status, body } = await upload(task, file('Scope ringkas.pdf', PDF, 'text/html'), rangga)
    expect(status).toBe(201)
    scope = body.data.id
    expect(body.data).toEqual({ id: expect.any(String), fileName: 'Scope ringkas.pdf', kind: 'PDF', size: PDF.length, mimeType: 'application/pdf', uploadedBy: { id: rangga, name: 'Rangga Aditama' }, createdAt: expect.any(String) })
    const [row] = await handle.db.select({ fileUrl: attachments.fileUrl }).from(attachments).where(eq(attachments.id, scope))
    expect(existsSync(join(root, row.fileUrl))).toBe(true)
    expect((await list(task)).body.data).toMatchObject({ total: 1, items: [{ id: scope, fileName: 'Scope ringkas.pdf' }] })
  })

  it('downloads the same bytes, as an attachment that is never sniffed', async () => {
    const response = await download(task, scope)
    expect(response.status).toBe(200)
    expect(new Uint8Array(await response.arrayBuffer())).toEqual(new Uint8Array(PDF))
    expect(response.headers.get('content-type')).toBe('application/pdf')
    expect(response.headers.get('x-content-type-options')).toBe('nosniff')
    expect(response.headers.get('content-disposition')).toBe(`attachment; filename="Scope ringkas.pdf"; filename*=UTF-8''Scope%20ringkas.pdf`)
    // A viewer reads every project; a vendor only their own issues, and nobody without a name.
    expect((await download(task, scope, viewer)).status).toBe(200)
    const vendor = await addPerson(handle.db, 'Vero Vendor', 'vendor')
    const refused = await download(task, scope, vendor)
    expect(refused.status).toBe(403)
    expect(await refused.json()).toEqual({ error: { code: 'forbidden', message: 'A vendor sees only the issues assigned to them; TSK-212 is not shared with Vero Vendor.' } })
    expect((await download(task, scope, 'someone')).status).toBe(400)
  })

  it('refuses a file the rules do not allow, saving nothing', async () => {
    const reason = async (f: File) => (await upload(task, f, rangga)).body.error.fields.file
    expect(await reason(file('SCOPE RINGKAS.PDF', PDF))).toBe('A file with this name is already attached.')
    expect(await reason(file('invoice.pdf', [0x4d, 0x5a, 0x90, 0x00]))).toBe('The content is not a PDF, although the name ends in .pdf.')
    expect(await reason(file('setup.exe', [0x4d, 0x5a]))).toBe('.exe files are not allowed.')
    expect(await reason(file('empty.png', []))).toBe('The file is empty.')
    const big = new Uint8Array(25 * 1024 * 1024 + 1)
    big.set(PDF)
    expect(await reason(file('big.pdf', big))).toBe('It is just over the 25.0 MB limit for a file.')
    expect((await list(task)).body.data.total).toBe(1)
  })

  it('checks the form and who uploads', async () => {
    expect((await upload(task, null, rangga)).status).toBe(400)
    expect((await upload(task, file('a.pdf', PDF))).body.error.fields).toEqual({ uploadedBy: 'Use the id of the person uploading.' })
    expect((await upload(task, file('a.pdf', PDF), viewer)).body.error.fields).toEqual({ uploadedBy: 'A viewer cannot change TSK-212.' })
    expect((await upload(crypto.randomUUID(), file('a.pdf', PDF), rangga)).status).toBe(404)
  })

  it('removes a file from the issue and the store; both changes are logged', async () => {
    const [row] = await handle.db.select({ fileUrl: attachments.fileUrl }).from(attachments).where(eq(attachments.id, scope))
    expect(await remove(task, scope, rangga)).toEqual({ status: 200, body: { data: { id: scope, fileName: 'Scope ringkas.pdf' } } })
    expect(existsSync(join(root, row.fileUrl))).toBe(false)
    expect((await download(task, scope)).status).toBe(404)
    expect((await remove(task, scope, rangga)).status).toBe(404)
    const log = await handle.db.select({ summary: activityLogs.summary }).from(activityLogs).where(eq(activityLogs.entityId, task)).orderBy(activityLogs.createdAt)
    expect(log.map(e => e.summary)).toEqual(['Attached Scope ringkas.pdf', 'Removed Scope ringkas.pdf'])
  })
})
