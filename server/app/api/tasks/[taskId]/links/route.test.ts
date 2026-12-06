import { eq } from 'drizzle-orm'
import { NextRequest } from 'next/server'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { activityLogs, projects, taskLinks, tasks, users } from '../../../../../db/schema'
import { demoDatabase, testDatabaseUrl } from '../../../../../test/database'
import { addMember, addPerson } from '../../../../../test/people'

const url = (taskId: string) => `http://localhost/api/tasks/${taskId}/links`
const json = async (response: Response) => ({ status: response.status, body: await response.json() })
let reader = crypto.randomUUID()
const list = async (taskId: string, as = reader) => {
  const { GET } = await import('./route')
  return json(await GET(new NextRequest(`${url(taskId)}?viewedBy=${as}`), { params: Promise.resolve({ taskId }) }))
}
const link = async (taskId: string, body: unknown) => {
  const { POST } = await import('./route')
  return json(await POST(new NextRequest(url(taskId), { method: 'POST', body: JSON.stringify(body) }), { params: Promise.resolve({ taskId }) }))
}
const unlink = async (taskId: string, linkId: string, changedBy: string) => {
  const { DELETE } = await import('./[linkId]/route')
  return json(await DELETE(new NextRequest(`${url(taskId)}/${linkId}?changedBy=${changedBy}`, { method: 'DELETE' }), { params: Promise.resolve({ taskId, linkId }) }))
}

describe('issue link routes: ids', () => {
  it('answers 404 for ids that are not UUIDs', async () => {
    expect((await list('TSK-212')).status).toBe(404)
  })
})

describe.skipIf(!testDatabaseUrl)('links between issues', () => {
  let handle: Awaited<ReturnType<typeof demoDatabase>>
  const issue: Record<string, string> = {}
  let rangga: string
  let vendor: string
  let ardy: string
  beforeAll(async () => {
    handle = await demoDatabase()
    process.env.DATABASE_URL = testDatabaseUrl
    const [crm] = await handle.db.select({ id: projects.id }).from(projects).where(eq(projects.code, 'CRM-P2'))
    const [hrm] = await handle.db.select({ id: projects.id }).from(projects).where(eq(projects.code, 'HRM-02'))
    ;[{ id: rangga }] = await handle.db.select({ id: users.id }).from(users).where(eq(users.name, 'Rangga Aditama'))
    ;[{ id: ardy }] = await handle.db.select({ id: users.id }).from(users).where(eq(users.name, 'Ardy Saputra'))
    vendor = await addPerson(handle.db, 'Vero Vendor', 'vendor')
    // Rangga works on both projects; Ardy only on CRM.
    await addMember(handle.db, hrm.id, rangga, 'ba')
    await addMember(handle.db, crm.id, ardy)
    reader = rangga
    const rows = await handle.db
      .insert(tasks)
      .values([
        { code: 'TSK-212', projectId: crm.id, type: 'Story', title: 'Lead capture form', assigneeId: vendor },
        { code: 'TSK-214', projectId: crm.id, type: 'Bug', priority: 'Urgent', title: 'Phone number lost on save' },
        { code: 'TSK-220', projectId: crm.id, title: 'Lead list' },
        { code: 'HRM-31', projectId: hrm.id, title: 'Employee import' },
      ])
      .returning({ id: tasks.id, code: tasks.code })
    for (const r of rows) issue[r.code] = r.id
  })
  afterAll(async () => {
    await handle?.pool.end()
  })

  let blockedBy: string

  it('links two issues; each reads the link from its own side', async () => {
    const { status, body } = await link(issue['TSK-212'], { changedBy: rangga, kind: 'blockedBy', target: 'TSK-214' })
    expect(status).toBe(201)
    blockedBy = body.data.link.id
    expect(body.data.link).toEqual({
      id: expect.any(String),
      kind: 'blockedBy',
      label: 'Is blocked by',
      issue: { id: issue['TSK-214'], code: 'TSK-214', title: 'Phone number lost on save', type: 'Bug', status: 'open', priority: 'Urgent', shared: true },
    })
    // Stored once, in the direction it reads: the bug blocks the story.
    const [row] = await handle.db.select().from(taskLinks).where(eq(taskLinks.id, blockedBy))
    expect(row).toMatchObject({ sourceTaskId: issue['TSK-214'], targetTaskId: issue['TSK-212'], linkType: 'blocks' })
    expect((await list(issue['TSK-214'])).body.data.items).toMatchObject([{ id: blockedBy, kind: 'blocks', label: 'Blocks', issue: { code: 'TSK-212' } }])
  })

  it('links across projects, by id as well as by code', async () => {
    expect((await link(issue['TSK-212'], { changedBy: rangga, kind: 'relates', target: issue['HRM-31'] })).body.data.link).toMatchObject({ kind: 'relates', issue: { code: 'HRM-31' } })
    expect((await list(issue['HRM-31'])).body.data.items).toMatchObject([{ kind: 'relates', issue: { code: 'TSK-212' } }])
  })

  it('links a pair once and never an issue to itself', async () => {
    const again = await link(issue['TSK-214'], { changedBy: rangga, kind: 'duplicates', target: 'TSK-212' })
    expect(again).toEqual({ status: 409, body: { error: { code: 'already_linked', message: 'TSK-214 and TSK-212 are already linked.' } } })
    expect((await link(issue['TSK-212'], { changedBy: rangga, kind: 'relates', target: 'TSK-212' })).body.error.fields).toEqual({ target: 'An issue cannot be linked to itself.' })
    expect((await link(issue['TSK-212'], { changedBy: rangga, kind: 'relates', target: 'TSK-999' })).body.error.fields).toEqual({ target: 'No issue TSK-999.' })
    expect((await link(issue['TSK-212'], { changedBy: rangga, kind: 'parent', target: 'TSK-220' })).status).toBe(400)
  })

  it('links only to issues the person may see, and shows the others by code alone', async () => {
    expect((await link(issue['TSK-220'], { changedBy: ardy, kind: 'relates', target: 'HRM-31' })).body.error.fields).toEqual({ target: 'HRM-31 is not shared with you.' })
    const { body } = await list(issue['TSK-212'], vendor)
    expect(body.data.items.map((l: { issue: unknown }) => l.issue)).toEqual([
      { id: issue['TSK-214'], code: 'TSK-214', shared: false },
      { id: issue['HRM-31'], code: 'HRM-31', shared: false },
    ])
    expect((await list(issue['TSK-214'], vendor)).status).toBe(403)
  })

  it('lets a vendor link only to issues shared with them', async () => {
    expect((await link(issue['TSK-212'], { changedBy: vendor, kind: 'relates', target: 'TSK-220' })).body.error.fields).toEqual({ target: 'TSK-220 is not shared with you.' })
    expect((await link(issue['TSK-220'], { changedBy: vendor, kind: 'relates', target: 'TSK-212' })).body.error.fields).toEqual({ changedBy: 'A vendor changes only the issues assigned to them; TSK-220 is not.' })
  })

  it('removes a link from both issues; both logs record each change', async () => {
    const { status, body } = await unlink(issue['TSK-214'], blockedBy, rangga)
    expect(status).toBe(200)
    expect(body.data.items).toEqual([])
    expect((await list(issue['TSK-212'])).body.data.items.map((l: { issue: { code: string } }) => l.issue.code)).toEqual(['HRM-31'])
    expect((await unlink(issue['TSK-214'], blockedBy, rangga)).status).toBe(404)
    const log = async (code: string) => (await handle.db.select({ summary: activityLogs.summary }).from(activityLogs).where(eq(activityLogs.entityId, issue[code])).orderBy(activityLogs.createdAt)).map(e => e.summary)
    expect(await log('TSK-212')).toEqual(['Linked: is blocked by TSK-214', 'Linked: relates to HRM-31', 'Link to TSK-214 removed'])
    expect(await log('TSK-214')).toEqual(['Linked: blocks TSK-212', 'Link to TSK-212 removed'])
  })
})
