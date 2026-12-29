import { randomBytes } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'
import { and, desc, eq, gt } from 'drizzle-orm'
import { strToU8, unzipSync, zipSync } from 'fflate'
import { NextRequest } from 'next/server'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { auditLogs, designFiles, designFileVersions, importReports, users } from '../../../../db/schema'
import { AUDIT_ACTIONS } from '../../../../domain/audit/actions'
import { hashPassword } from '../../../../domain/auth/password'
import { emptyFigcraft } from '../../../../domain/designFiles/emptyTemplate'
import { checkFigcraft, detectDesignFormat, MAX_DESIGN_FILE_BYTES, sha256Hex } from '../../../../domain/designFiles/figcraftZip'
import { SESSION_COOKIE } from '../../../../http/studio'
import { demoDatabase, testDatabaseUrl } from '../../../../test/database'
import { sampleFig } from '../../../../../tests/fixtures/sample-fig.mjs'

// Studio file API (/api/studio/files): every endpoint, the access matrix, save conflicts, imports
// of .figcraft and .fig, the bin, shares, Figpulu data and the audit entries they leave.

const secret = () => `pw-${randomBytes(12).toString('base64url')}`
const BASE = 'http://localhost/api/studio'
const SAMPLE_FIGCRAFT = 'design/figcraft/dashboard-mobil/dashboard-mobil.figcraft'
const SAMPLE_FIG = sampleFig().path
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4])

/** A small valid .figcraft; marker ends up inside document.json. */
const figcraft = (marker: string, withThumb = false) =>
  Buffer.from(zipSync({ 'document.json': strToU8(JSON.stringify({ format: 'figcraft', version: 1, name: marker, pages: [1], nodes: {} })), ...(withThumb ? { 'thumbnail.png': new Uint8Array(PNG) } : {}) }))

type Opts = { cookie?: string; body?: unknown; bytes?: Buffer; form?: FormData; headers?: Record<string, string> }
function request(method: string, path: string, opts: Opts = {}) {
  const headers = new Headers({ 'user-agent': 'vitest', ...(opts.headers ?? {}) })
  if (method !== 'GET') headers.set('origin', 'http://localhost')
  if (opts.cookie) headers.set('cookie', `${SESSION_COOKIE}=${opts.cookie}`)
  let body: BodyInit | undefined
  if (opts.form) body = opts.form
  else if (opts.bytes) {
    body = new Uint8Array(opts.bytes)
    headers.set('content-type', 'application/zip')
  } else if (opts.body !== undefined) {
    body = typeof opts.body === 'string' ? opts.body : JSON.stringify(opts.body)
    headers.set('content-type', 'application/json')
  }
  return new NextRequest(`${BASE}${path}`, { method, headers, body })
}

const routes = {
  login: () => import('../auth/login/route'),
  audit: () => import('../audit/route'),
  files: () => import('./route'),
  importer: () => import('./import/route'),
  file: () => import('./[id]/route'),
  content: () => import('./[id]/content/route'),
  thumbnail: () => import('./[id]/thumbnail/route'),
  restore: () => import('./[id]/restore/route'),
  versions: () => import('./[id]/versions/route'),
  versionRestore: () => import('./[id]/versions/[no]/restore/route'),
  shares: () => import('./[id]/shares/route'),
  labels: () => import('./[id]/figpulu/labels/route'),
  prototype: () => import('./[id]/figpulu/prototype/route'),
  report: () => import('./[id]/import-report/route'),
  duplicate: () => import('./[id]/duplicate/route'),
}

const p = (id: string) => ({ params: Promise.resolve({ id }) })
const out = async (response: Response) => {
  const type = response.headers.get('content-type') ?? ''
  return { status: response.status, body: type.includes('json') ? await response.json() : null, response }
}

describe.skipIf(!testDatabaseUrl)('/api/studio/files', () => {
  let handle: Awaited<ReturnType<typeof demoDatabase>>
  let db: typeof handle.db
  type Person = { id: string; email: string; cookie: string }
  let owner: Person, editor: Person, viewer: Person, stranger: Person, admin: Person

  async function person(name: string, role: 'member' | 'admin' = 'member'): Promise<Person> {
    const password = secret()
    const email = `${name}@files.test`
    const [row] = await db.insert(users).values({ name, email, globalRole: role, passwordHash: await hashPassword(password) }).returning({ id: users.id })
    const response = await (await routes.login()).POST(request('POST', '/auth/login', { body: { email, password } }))
    expect(response.status).toBe(200)
    const cookie = response.headers.getSetCookie().find(c => c.startsWith(`${SESSION_COOKIE}=`))!.split(';')[0].split('=')[1]
    return { id: row.id, email, cookie }
  }

  // API calls
  const list = async (who: Person, scope = 'mine') => out(await (await routes.files()).GET(request('GET', `/files?scope=${scope}`, { cookie: who.cookie })))
  const create = async (who: Person, name: unknown) => out(await (await routes.files()).POST(request('POST', '/files', { cookie: who.cookie, body: { name } })))
  const importUpload = async (who: Person, bytes: Buffer, filename: string, name?: string) => {
    const form = new FormData()
    form.set('file', new File([new Uint8Array(bytes)], filename))
    if (name) form.set('name', name)
    return out(await (await routes.importer()).POST(request('POST', '/files/import', { cookie: who.cookie, form })))
  }
  const meta = async (who: Person, id: string) => out(await (await routes.file()).GET(request('GET', `/files/${id}`, { cookie: who.cookie }), p(id)))
  const rename = async (who: Person, id: string, name: string) => out(await (await routes.file()).PATCH(request('PATCH', `/files/${id}`, { cookie: who.cookie, body: { name } }), p(id)))
  const remove = async (who: Person, id: string) => out(await (await routes.file()).DELETE(request('DELETE', `/files/${id}`, { cookie: who.cookie }), p(id)))
  const restoreFile = async (who: Person, id: string) => out(await (await routes.restore()).POST(request('POST', `/files/${id}/restore`, { cookie: who.cookie }), p(id)))
  const content = async (who: Person, id: string, query = '') => {
    const response = await (await routes.content()).GET(request('GET', `/files/${id}/content${query}`, { cookie: who.cookie }), p(id))
    return { status: response.status, response, bytes: response.status === 200 ? Buffer.from(await response.arrayBuffer()) : null }
  }
  const save = async (who: Person, id: string, bytes: Buffer, base?: number | string) =>
    out(await (await routes.content()).PUT(request('PUT', `/files/${id}/content`, { cookie: who.cookie, bytes, headers: base === undefined ? {} : { 'if-match': String(base) } }), p(id)))
  const thumbnail = async (who: Person, id: string, query = '', headers: Record<string, string> = {}) =>
    (await routes.thumbnail()).GET(request('GET', `/files/${id}/thumbnail${query}`, { cookie: who.cookie, headers }), p(id))
  const versions = async (who: Person, id: string) => out(await (await routes.versions()).GET(request('GET', `/files/${id}/versions`, { cookie: who.cookie }), p(id)))
  const restoreVersion = async (who: Person, id: string, no: string | number) =>
    out(await (await routes.versionRestore()).POST(request('POST', `/files/${id}/versions/${no}/restore`, { cookie: who.cookie }), { params: Promise.resolve({ id, no: String(no) }) }))
  const shares = async (who: Person, id: string) => out(await (await routes.shares()).GET(request('GET', `/files/${id}/shares`, { cookie: who.cookie }), p(id)))
  const share = async (who: Person, id: string, email: string, role: string) => out(await (await routes.shares()).PUT(request('PUT', `/files/${id}/shares`, { cookie: who.cookie, body: { email, role } }), p(id)))
  const unshare = async (who: Person, id: string, query: string) => out(await (await routes.shares()).DELETE(request('DELETE', `/files/${id}/shares?${query}`, { cookie: who.cookie }), p(id)))
  const figpulu = (kind: 'labels' | 'prototype') => ({
    get: async (who: Person, id: string) => out(await (await routes[kind]()).GET(request('GET', `/files/${id}/figpulu/${kind}`, { cookie: who.cookie }), p(id))),
    put: async (who: Person, id: string, body: unknown) => out(await (await routes[kind]()).PUT(request('PUT', `/files/${id}/figpulu/${kind}`, { cookie: who.cookie, body }), p(id))),
  })
  const report = async (who: Person, id: string) => out(await (await routes.report()).GET(request('GET', `/files/${id}/import-report`, { cookie: who.cookie }), p(id)))

  const duplicate = async (who: Person, id: string, body?: unknown) =>
    out(await (await routes.duplicate()).POST(request('POST', `/files/${id}/duplicate`, { cookie: who.cookie, body }), p(id)))
  const lastAudit = async (action: string) => (await db.select().from(auditLogs).where(eq(auditLogs.action, action)).orderBy(desc(auditLogs.id)).limit(1))[0]
  const currentNo = async (who: Person, id: string) => (await meta(who, id)).body.data.file.currentVersion.no as number

  /** A file of the owner's, shared with editor and viewer. */
  async function sharedFile(name: string) {
    const made = await create(owner, name)
    const id = made.body.data.file.id as string
    expect((await share(owner, id, editor.email, 'editor')).status).toBe(201)
    expect((await share(owner, id, viewer.email, 'viewer')).status).toBe(201)
    return id
  }

  let auditStart = 0

  beforeAll(async () => {
    handle = await demoDatabase()
    db = handle.db
    process.env.DATABASE_URL = testDatabaseUrl
    delete process.env.TRUST_PROXY
    owner = await person('files.owner')
    editor = await person('files.editor')
    viewer = await person('files.viewer')
    stranger = await person('files.stranger')
    admin = await person('files.admin', 'admin')
    const [last] = await db.select({ id: auditLogs.id }).from(auditLogs).orderBy(desc(auditLogs.id)).limit(1)
    auditStart = last?.id ?? 0
  })
  afterAll(async () => {
    await handle?.pool.end()
  })

  describe('format checks (no API)', () => {
    it('knows a .figcraft, a .fig and neither from the bytes', () => {
      expect(detectDesignFormat(figcraft('a'))).toBe('figcraft')
      expect(detectDesignFormat(Buffer.from(zipSync({ 'canvas.fig': new Uint8Array([1]) })))).toBe('fig')
      expect(detectDesignFormat(Buffer.from('fig-kiwi\u0000\u0001'))).toBe('fig')
      expect(detectDesignFormat(Buffer.from('not a design file'))).toBeNull()
      expect(detectDesignFormat(Buffer.from(zipSync({ 'other.txt': new Uint8Array([1]) })))).toBeNull()
      expect(checkFigcraft(Buffer.from(zipSync({ 'document.json': strToU8('{oops') }))).ok).toBe(false)
      expect(checkFigcraft(Buffer.from(zipSync({ 'document.json': strToU8('[]') }))).ok).toBe(false)
    })

    it('keeps an empty template FigCraft saved itself: a zip with a one-page document', () => {
      const check = checkFigcraft(emptyFigcraft())
      expect(check).toMatchObject({ ok: true, thumbnail: null })
      const doc = JSON.parse(Buffer.from(unzipSync(emptyFigcraft())['document.json']).toString('utf8'))
      expect(doc).toMatchObject({ format: 'figcraft', version: 1, pages: [1] })
      expect(doc.nodes['1'].type).toBe('page')
    })
  })

  describe('create, list, open', () => {
    it('creates an empty file as version 1 and lists it for the owner only', async () => {
      const made = await create(owner, '  Dashboard Baru  ')
      expect(made.status).toBe(201)
      const file = made.body.data.file
      expect(file).toMatchObject({ name: 'Dashboard Baru', source: 'created', myRole: 'owner', owner: { id: owner.id, email: owner.email }, thumbnailUrl: null })
      expect(file.currentVersion).toMatchObject({ no: 1, createdBy: { id: owner.id, name: 'files.owner' } })
      expect((await list(owner)).body.data.some((f: { id: string }) => f.id === file.id)).toBe(true)
      expect((await list(stranger)).body.data.some((f: { id: string }) => f.id === file.id)).toBe(false)
      expect((await list(admin)).body.data.some((f: { id: string }) => f.id === file.id)).toBe(false)
      expect(await lastAudit('file.created')).toMatchObject({ actorUserId: owner.id, entityType: 'design_file', entityId: file.id, details: { name: 'Dashboard Baru', versionNo: 1 } })

      const opened = await content(owner, file.id, '?purpose=open')
      expect(opened.status).toBe(200)
      expect(opened.response.headers.get('content-type')).toBe('application/zip')
      expect(opened.response.headers.get('content-disposition')).toContain('filename="Dashboard Baru.figcraft"')
      expect(opened.response.headers.get('x-version-no')).toBe('1')
      expect(opened.bytes!.equals(emptyFigcraft('Dashboard Baru'))).toBe(true)
      // The document inside carries the file name, so the FigCraft tab is not called "empty".
      expect(JSON.parse(Buffer.from(unzipSync(opened.bytes!)['document.json']).toString('utf8'))).toMatchObject({ name: 'Dashboard Baru', pages: [1] })
      expect(checkFigcraft(opened.bytes!).ok).toBe(true)
      expect(await lastAudit('file.opened')).toMatchObject({ actorUserId: owner.id, entityId: file.id, details: { versionNo: 1, role: 'owner' } })
      expect((await content(owner, file.id)).status).toBe(200)
      expect(await lastAudit('file.downloaded')).toMatchObject({ actorUserId: owner.id, entityId: file.id })
      // Without TRUST_PROXY the forwarded address is not believed.
      expect((await lastAudit('file.downloaded')).ip).toBeNull()
    })

    it('validates names, scopes and version numbers', async () => {
      expect((await create(owner, '   ')).status).toBe(400)
      expect((await create(owner, 'x'.repeat(201))).status).toBe(400)
      expect((await list(owner, 'everything')).status).toBe(400)
      const id = (await create(owner, 'Versi')).body.data.file.id
      expect((await content(owner, id, '?version=abc')).status).toBe(400)
      expect((await content(owner, id, '?version=9')).status).toBe(404)
    })

    it('answers 401 without a session and refuses a cross-site write', async () => {
      expect((await (await routes.files()).GET(request('GET', '/files'))).status).toBe(401)
      const headers = new Headers({ origin: 'https://evil.example', cookie: `${SESSION_COOKIE}=${owner.cookie}`, 'content-type': 'application/json' })
      const response = await (await routes.files()).POST(new NextRequest(`${BASE}/files`, { method: 'POST', headers, body: JSON.stringify({ name: 'x' }) }))
      expect(response.status).toBe(403)
    })
  })

  describe('import', () => {
    it('stores a .figcraft as it is, with its thumbnail and an empty import report', async () => {
      const bytes = readFileSync(SAMPLE_FIGCRAFT)
      const res = await importUpload(owner, bytes, 'dashboard-mobil.figcraft')
      expect(res.status).toBe(201)
      const file = res.body.data.file
      expect(file).toMatchObject({ name: 'dashboard-mobil', source: 'imported_figcraft', currentVersion: { no: 1, sizeBytes: bytes.length, sha256: sha256Hex(bytes) } })
      expect(file.thumbnailUrl).toBe(`/api/studio/files/${file.id}/thumbnail?version=1`)
      expect(res.body.data.importReport).toMatchObject({ sourceFormat: 'figcraft', sourceSize: bytes.length, warnings: [] })
      expect((await content(owner, file.id)).bytes!.equals(bytes)).toBe(true)
      const [version] = await db.select({ origin: designFileVersions.origin }).from(designFileVersions).where(eq(designFileVersions.fileId, file.id))
      expect(version.origin).toBe('import')
      expect(await lastAudit('file.imported')).toMatchObject({ actorUserId: owner.id, entityId: file.id, result: 'success', details: { format: 'figcraft', size: bytes.length, warnings: 0 } })

      const thumb = await thumbnail(owner, file.id, '?version=1')
      expect(thumb.status).toBe(200)
      expect(thumb.headers.get('content-type')).toBe('image/png')
      const etag = thumb.headers.get('etag')!
      expect(etag).toBe(`"${sha256Hex(bytes)}"`)
      expect(thumb.headers.get('cache-control')).toContain('immutable')
      const png = Buffer.from(await thumb.arrayBuffer())
      expect(png.equals(Buffer.from(unzipSync(bytes)['thumbnail.png']))).toBe(true)
      expect((await thumbnail(owner, file.id, '?version=1', { 'if-none-match': etag })).status).toBe(304)
      expect((await thumbnail(owner, file.id)).status).toBe(200)

      const reports = await report(owner, file.id)
      expect(reports.body.data).toHaveLength(1)
      expect(reports.body.data[0]).toMatchObject({ versionNo: 1, sourceFilename: 'dashboard-mobil.figcraft', sourceFormat: 'figcraft', warnings: [] })
    })

    it.skipIf(!SAMPLE_FIG)(
      'converts a Figma .fig with the FigCraft engine and keeps what it could not read',
      async () => {
        const bytes = readFileSync(SAMPLE_FIG!)
        const res = await importUpload(owner, bytes, 'contoh-impor.fig', 'Contoh Impor')
        expect(res.status).toBe(201)
        const file = res.body.data.file
        expect(file).toMatchObject({ name: 'Contoh Impor', source: 'imported_fig' })
        expect(Array.isArray(res.body.data.importReport.warnings)).toBe(true)
        const stored = (await content(owner, file.id)).bytes!
        expect(checkFigcraft(stored).ok).toBe(true)
        const doc = JSON.parse(Buffer.from(unzipSync(stored)['document.json']).toString('utf8'))
        expect(doc.format).toBe('figcraft')
        expect(doc.pages.length).toBe(3)
        const [row] = await db.select().from(importReports).where(eq(importReports.fileId, file.id))
        expect(row).toMatchObject({ sourceFormat: 'fig', sourceSize: bytes.length, sourceFilename: 'contoh-impor.fig' })
        expect(await lastAudit('file.imported')).toMatchObject({ entityId: file.id, details: { format: 'fig', size: bytes.length, warnings: (row.warnings as unknown[]).length } })
      },
      120_000,
    )

    it('judges by content: a text file named .figcraft, or a broken .fig, is refused and logged', async () => {
      const fake = await importUpload(owner, Buffer.from('bukan zip sama sekali'), 'palsu.figcraft')
      expect(fake.status).toBe(422)
      expect(fake.body.error.code).toBe('invalid_file')
      expect(await lastAudit('file.imported')).toMatchObject({ actorUserId: owner.id, result: 'failure', entityId: null, details: { reason: 'unknown_format', sourceFilename: 'palsu.figcraft' } })
      expect((await importUpload(owner, Buffer.from(zipSync({ 'readme.txt': strToU8('hi') })), 'kosong.figcraft')).status).toBe(422)
      const badJson = await importUpload(owner, Buffer.from(zipSync({ 'document.json': strToU8('{rusak') })), 'rusak.figcraft')
      expect(badJson.status).toBe(422)
      const brokenFig = await importUpload(owner, Buffer.from(zipSync({ 'canvas.fig': strToU8('bukan kanvas') })), 'rusak.fig')
      expect(brokenFig.status).toBe(422)
      expect(await lastAudit('file.imported')).toMatchObject({ result: 'failure', details: { reason: 'fig_unreadable' } })
    }, 60_000)

    it('refuses a file over 50 MB', async () => {
      const big = Buffer.alloc(MAX_DESIGN_FILE_BYTES + 1, 1)
      const res = await importUpload(owner, big, 'besar.figcraft')
      expect(res.status).toBe(413)
      expect(res.body.error).toMatchObject({ code: 'too_large', maxBytes: MAX_DESIGN_FILE_BYTES })
      const id = (await create(owner, 'Besar')).body.data.file.id
      expect((await save(owner, id, big, 1)).status).toBe(413)
      expect((await (await routes.importer()).POST(request('POST', '/files/import', { cookie: owner.cookie, body: { name: 'x' } }))).status).toBe(400)
    })
  })

  describe('save', () => {
    it('makes a new version, skips identical content, and refuses a stale base with 409', async () => {
      const id = await sharedFile('Simpan')
      const v2 = await save(owner, id, figcraft('satu', true), 1)
      expect(v2.status).toBe(201)
      expect(v2.body.data).toMatchObject({ unchanged: false, version: { no: 2 } })
      expect(await lastAudit('file.saved')).toMatchObject({ actorUserId: owner.id, entityId: id, details: { versionNo: 2, unchanged: false, size: figcraft('satu', true).length } })

      const same = await save(editor, id, figcraft('satu', true), '"2"')
      expect(same.status).toBe(200)
      expect(same.body.data).toMatchObject({ unchanged: true, version: { no: 2 } })
      expect(await lastAudit('file.saved')).toMatchObject({ actorUserId: editor.id, details: { versionNo: 2, unchanged: true } })

      // Two editors start from version 2; the first to save wins, the second gets 409.
      expect((await save(editor, id, figcraft('editor'), 2)).status).toBe(201)
      const late = await save(owner, id, figcraft('owner'), 2)
      expect(late.status).toBe(409)
      expect(late.body.error).toMatchObject({ code: 'version_conflict', currentVersion: { no: 3, createdBy: { id: editor.id } } })
      expect(await lastAudit('file.save_conflict')).toMatchObject({ actorUserId: owner.id, entityId: id, result: 'failure', details: { baseVersion: 2, currentVersion: 3 } })
      expect(await currentNo(owner, id)).toBe(3)

      expect((await save(owner, id, figcraft('x'))).status).toBe(428)
      expect((await save(owner, id, figcraft('x'), 'abc')).status).toBe(400)
      const bad = await save(owner, id, Buffer.from('bukan zip'), 3)
      expect(bad.status).toBe(422)
      expect(bad.body.error.code).toBe('invalid_file')
      expect((await save(owner, id, Buffer.from(zipSync({ 'x.txt': strToU8('x') })), 3)).status).toBe(422)
    })

    it('saves sequentially when two saves race on the same base', async () => {
      const id = (await create(owner, 'Balapan')).body.data.file.id
      const [a, b] = await Promise.all([save(owner, id, figcraft('a'), 1), save(owner, id, figcraft('b'), 1)])
      expect([a.status, b.status].sort()).toEqual([201, 409])
      expect(await currentNo(owner, id)).toBe(2)
    })

    it('lists versions and restores an old one as a new version', async () => {
      const id = (await create(owner, 'Riwayat')).body.data.file.id
      await save(owner, id, figcraft('v2', true), 1)
      await save(owner, id, figcraft('v3'), 2)
      const listed = await versions(owner, id)
      expect(listed.body.data.map((v: { no: number }) => v.no)).toEqual([3, 2, 1])
      expect(listed.body.data[0]).toMatchObject({ no: 3, origin: 'save', isCurrent: true, createdBy: { id: owner.id }, thumbnailUrl: null })
      expect(listed.body.data[1].thumbnailUrl).toBe(`/api/studio/files/${id}/thumbnail?version=2`)
      expect(listed.body.data[2]).toMatchObject({ no: 1, note: 'File baru' })

      const restored = await restoreVersion(owner, id, 2)
      expect(restored.status).toBe(201)
      expect(restored.body.data.version).toMatchObject({ no: 4, restoredFrom: 2 })
      expect((await content(owner, id)).bytes!.equals(figcraft('v2', true))).toBe(true)
      expect((await versions(owner, id)).body.data[0]).toMatchObject({ no: 4, origin: 'restore', note: 'Dipulihkan dari versi 2', isCurrent: true })
      expect(await lastAudit('file.restored_version')).toMatchObject({ entityId: id, details: { fromVersion: 2, versionNo: 4 } })
      expect((await content(owner, id, '?version=3')).bytes!.equals(figcraft('v3'))).toBe(true)
      expect((await restoreVersion(owner, id, 99)).status).toBe(404)
      expect((await restoreVersion(owner, id, 'x')).status).toBe(404)
    })
  })

  describe('access matrix', () => {
    it('gives owner, editor and viewer their rights, and nothing to others (admins included)', async () => {
      const id = await sharedFile('Matriks')
      await save(owner, id, figcraft('matriks', true), 1)
      const people = { owner, editor, viewer, stranger, admin }
      type Who = keyof typeof people
      const expectStatus = async (label: string, call: (who: Person) => Promise<number>, expected: Record<Who, number>) => {
        const got: Record<string, number> = {}
        for (const who of Object.keys(people) as Who[]) got[who] = await call(people[who])
        expect({ label, ...got }).toEqual({ label, ...expected })
      }
      const read = { owner: 200, editor: 200, viewer: 200, stranger: 404, admin: 404 }
      await expectStatus('metadata', async w => (await meta(w, id)).status, read)
      await expectStatus('open', async w => (await content(w, id, '?purpose=open')).status, read)
      await expectStatus('download', async w => (await content(w, id)).status, read)
      await expectStatus('thumbnail', async w => (await thumbnail(w, id)).status, read)
      await expectStatus('versions', async w => (await versions(w, id)).status, read)
      await expectStatus('import report', async w => (await report(w, id)).status, read)
      await expectStatus('figpulu labels read', async w => (await figpulu('labels').get(w, id)).status, read)
      await expectStatus('figpulu prototype read', async w => (await figpulu('prototype').get(w, id)).status, read)

      let n = 0
      await expectStatus('save', async w => (await save(w, id, figcraft(`matriks-${++n}`), await currentNo(owner, id))).status, { owner: 201, editor: 201, viewer: 403, stranger: 404, admin: 404 })
      await expectStatus('restore version', async w => (await restoreVersion(w, id, 1)).status, { owner: 201, editor: 201, viewer: 403, stranger: 404, admin: 404 })
      await expectStatus('figpulu labels write', async w => (await figpulu('labels').put(w, id, { a: 1 })).status, { owner: 200, editor: 200, viewer: 403, stranger: 404, admin: 404 })
      await expectStatus('figpulu prototype write', async w => (await figpulu('prototype').put(w, id, { v: 2, flows: [] })).status, { owner: 200, editor: 200, viewer: 403, stranger: 404, admin: 404 })
      const ownerOnly = { owner: 200, editor: 403, viewer: 403, stranger: 404, admin: 404 }
      await expectStatus('rename', async w => (await rename(w, id, 'Matriks')).status, ownerOnly)
      await expectStatus('shares list', async w => (await shares(w, id)).status, ownerOnly)
      await expectStatus('share', async w => (await share(w, id, viewer.email, 'viewer')).status, ownerOnly)
      await expectStatus('restore from bin (not in bin)', async w => (await restoreFile(w, id)).status, { owner: 404, editor: 403, viewer: 403, stranger: 404, admin: 404 })
      await expectStatus('delete', async w => (w === owner ? 200 : (await remove(w, id)).status), { ...ownerOnly })

      // The refusals are in the log, as access.denied on this file.
      const denied = await db
        .select()
        .from(auditLogs)
        .where(and(eq(auditLogs.action, 'access.denied'), eq(auditLogs.entityId, id)))
      expect(denied.some(d => d.actorUserId === stranger.id && (d.details as { reason: string }).reason === 'no_access')).toBe(true)
      expect(denied.some(d => d.actorUserId === admin.id && (d.details as { reason: string }).reason === 'no_access')).toBe(true)
      expect(denied.some(d => d.actorUserId === viewer.id && (d.details as { reason: string; role: string }).reason === 'role_insufficient')).toBe(true)
      expect(denied.every(d => d.result === 'denied' && d.entityType === 'design_file')).toBe(true)
    }, 60_000)

    it('answers a missing file and a file of someone else the same way', async () => {
      const someone = (await create(stranger, 'Punya Orang')).body.data.file.id
      const missing = '00000000-0000-4000-8000-000000000000'
      const a = await meta(owner, someone)
      const b = await meta(owner, missing)
      const c = await meta(owner, 'bukan-uuid')
      expect([a.status, b.status, c.status]).toEqual([404, 404, 404])
      expect(a.body).toEqual(b.body)
      expect(b.body).toEqual(c.body)
      expect((await lastAudit('access.denied')).details).toMatchObject({ reason: 'no_access' })
    })
  })

  describe('rename, bin', () => {
    it('renames, moves to the bin, lists the bin and restores (owner only)', async () => {
      const id = await sharedFile('Lama')
      const renamed = await rename(owner, id, 'Baru')
      expect(renamed.body.data.file.name).toBe('Baru')
      expect(await lastAudit('file.renamed')).toMatchObject({ entityId: id, details: { from: 'Lama', to: 'Baru' } })

      expect((await remove(owner, id)).status).toBe(200)
      expect(await lastAudit('file.deleted')).toMatchObject({ entityId: id, details: { name: 'Baru' } })
      const [row] = await db.select({ deletedAt: designFiles.deletedAt }).from(designFiles).where(eq(designFiles.id, id))
      expect(row.deletedAt).not.toBeNull()
      expect((await list(owner)).body.data.some((f: { id: string }) => f.id === id)).toBe(false)
      expect((await list(owner, 'trash')).body.data.some((f: { id: string }) => f.id === id)).toBe(true)
      expect((await list(editor, 'shared')).body.data.some((f: { id: string }) => f.id === id)).toBe(false)
      const inBin = await meta(owner, id)
      expect(inBin.status).toBe(404)
      expect(inBin.body.error.code).toBe('in_trash')
      expect((await meta(editor, id)).body.error.code).toBe('not_found')
      expect((await content(editor, id)).status).toBe(404)
      expect((await restoreFile(editor, id)).status).toBe(404)

      expect((await restoreFile(owner, id)).status).toBe(200)
      expect(await lastAudit('file.restored')).toMatchObject({ entityId: id, actorUserId: owner.id })
      expect((await list(owner)).body.data.some((f: { id: string }) => f.id === id)).toBe(true)
      expect((await list(editor, 'shared')).body.data.find((f: { id: string }) => f.id === id)).toMatchObject({ myRole: 'editor', owner: { id: owner.id } })
    })
  })

  describe('shares', () => {
    it('adds, changes and removes shares by email, never to oneself or an inactive or unknown user', async () => {
      const id = (await create(owner, 'Bagikan')).body.data.file.id
      const added = await share(owner, id, editor.email.toUpperCase(), 'viewer')
      expect(added.status).toBe(201)
      expect(added.body.data).toMatchObject({ change: 'added', share: { role: 'viewer', user: { id: editor.id } } })
      expect(await lastAudit('file.shared')).toMatchObject({ entityId: id, details: { userId: editor.id, role: 'viewer' } })
      expect((await share(owner, id, editor.email, 'viewer')).body.data.change).toBe('unchanged')
      expect((await share(owner, id, editor.email, 'editor')).body.data.change).toBe('updated')
      expect(await lastAudit('file.share_updated')).toMatchObject({ entityId: id, details: { from: 'viewer', to: 'editor' } })
      expect((await shares(owner, id)).body.data).toEqual([expect.objectContaining({ role: 'editor', user: expect.objectContaining({ id: editor.id, email: editor.email }) })])

      expect((await share(owner, id, owner.email, 'viewer')).status).toBe(422)
      expect((await share(owner, id, 'tidak.ada@files.test', 'viewer')).status).toBe(422)
      const [inactive] = await db.insert(users).values({ name: 'nonaktif', email: 'nonaktif@files.test', globalRole: 'member', isActive: false }).returning({ id: users.id })
      expect(inactive.id).toBeTruthy()
      expect((await share(owner, id, 'nonaktif@files.test', 'viewer')).status).toBe(422)
      expect((await share(owner, id, editor.email, 'admin')).status).toBe(400)

      expect((await list(editor, 'shared')).body.data.some((f: { id: string }) => f.id === id)).toBe(true)
      expect((await unshare(owner, id, `email=${encodeURIComponent(editor.email)}`)).status).toBe(200)
      expect(await lastAudit('file.unshared')).toMatchObject({ entityId: id, details: { userId: editor.id, role: 'editor' } })
      expect((await unshare(owner, id, `userId=${editor.id}`)).status).toBe(404)
      expect((await unshare(owner, id, '')).status).toBe(400)
      expect((await meta(editor, id)).status).toBe(404)
    })
  })

  describe('Figpulu data', () => {
    it('keeps labels and prototype per person, shows the owner’s to a viewer, and checks the shape and size', async () => {
      const id = await sharedFile('Figpulu')
      const labels = figpulu('labels')
      const proto = figpulu('prototype')
      expect((await labels.get(owner, id)).body.data).toEqual({ data: null, updatedAt: null, userId: null, own: false })
      expect((await labels.put(owner, id, { '12:3': 'Tombol Simpan' })).status).toBe(200)
      expect(await lastAudit('figpulu.labels_saved')).toMatchObject({ actorUserId: owner.id, entityId: id })
      expect((await labels.get(viewer, id)).body.data).toMatchObject({ data: { '12:3': 'Tombol Simpan' }, userId: owner.id, own: false })
      expect((await labels.put(editor, id, { '12:3': 'Simpan' })).status).toBe(200)
      expect((await labels.get(editor, id)).body.data).toMatchObject({ data: { '12:3': 'Simpan' }, own: true })
      expect((await labels.get(owner, id)).body.data.data).toEqual({ '12:3': 'Tombol Simpan' })

      expect((await proto.put(owner, id, { v: 1 })).status).toBe(422)
      expect((await proto.put(owner, id, [1, 2])).status).toBe(422)
      expect((await labels.put(owner, id, '"teks"')).status).toBe(422)
      expect((await labels.put(owner, id, '{rusak')).status).toBe(400)
      const ok = await proto.put(owner, id, { v: 2, flows: [{ from: '1', to: '2' }] })
      expect(ok.status).toBe(200)
      expect(await lastAudit('figpulu.prototype_saved')).toMatchObject({ actorUserId: owner.id, entityId: id })
      expect((await proto.get(viewer, id)).body.data.data).toEqual({ v: 2, flows: [{ from: '1', to: '2' }] })
      const big = await labels.put(owner, id, { blob: 'x'.repeat(1024 * 1024) })
      expect(big.status).toBe(413)
    })
  })

  describe('duplicate', () => {
    it('copies the current version into a new file of the caller, renames the document, logs file.duplicated', async () => {
      const id = await sharedFile('Asli')
      await save(owner, id, Buffer.from(zipSync({ 'document.json': strToU8(JSON.stringify({ format: 'figcraft', version: 1, name: 'Asli', pages: [1], nodes: {} })), 'thumbnail.png': new Uint8Array(PNG) })), 1)
      const made = await duplicate(owner, id)
      expect(made.status).toBe(201)
      const copy = made.body.data.file
      expect(copy).toMatchObject({ name: 'Salinan Asli', source: 'created', myRole: 'owner', shareCount: 0, currentVersion: { no: 1 } })
      expect(copy.id).not.toBe(id)
      expect(copy.thumbnailUrl).toBe(`/api/studio/files/${copy.id}/thumbnail?version=1`)
      const bytes = (await content(owner, copy.id)).bytes!
      expect(checkFigcraft(bytes).ok).toBe(true)
      expect(JSON.parse(Buffer.from(unzipSync(bytes)['document.json']).toString('utf8')).name).toBe('Salinan Asli')
      const [v1] = (await versions(owner, copy.id)).body.data
      expect(v1).toMatchObject({ no: 1, origin: 'save', note: 'Duplikat dari Asli versi 2' })
      expect(await lastAudit('file.duplicated')).toMatchObject({
        actorUserId: owner.id,
        entityType: 'design_file',
        entityId: copy.id,
        details: { name: 'Salinan Asli', sourceFileId: id, sourceName: 'Asli', sourceVersion: 2, versionNo: 1 },
      })
      // The source is untouched, and its share count is the owner's to see.
      expect(await currentNo(owner, id)).toBe(2)
      expect((await list(owner)).body.data.find((f: { id: string }) => f.id === id).shareCount).toBe(2)
      expect((await list(editor, 'shared')).body.data.find((f: { id: string }) => f.id === id).shareCount).toBeNull()
    })

    it('lets an editor or viewer copy into their own files, with a chosen name; others get 404', async () => {
      const id = await sharedFile('Bersama')
      const byViewer = await duplicate(viewer, id, { name: 'Punya Viewer' })
      expect(byViewer.status).toBe(201)
      expect(byViewer.body.data.file).toMatchObject({ name: 'Punya Viewer', myRole: 'owner', owner: { id: viewer.id } })
      expect((await list(viewer)).body.data.some((f: { id: string }) => f.id === byViewer.body.data.file.id)).toBe(true)
      expect((await list(owner)).body.data.some((f: { id: string }) => f.id === byViewer.body.data.file.id)).toBe(false)
      expect((await duplicate(stranger, id)).status).toBe(404)
      expect((await duplicate(admin, id)).status).toBe(404)
      expect((await duplicate(editor, id, { name: '' })).status).toBe(400)
      expect((await duplicate(editor, id, { name: 'x', extra: 1 })).status).toBe(400)
      expect((await duplicate(editor, id, 'bukan json{')).status).toBe(400)
      await remove(owner, id)
      expect((await duplicate(editor, id)).status).toBe(404)
    })
  })

  describe('audit', () => {
    it('logs every file action on the file, with no file content in details', async () => {
      const rows = await db.select().from(auditLogs).where(gt(auditLogs.id, auditStart))
      const actions = new Set(rows.map(r => r.action))
      for (const a of [
        'file.created',
        'file.imported',
        'file.opened',
        'file.downloaded',
        'file.saved',
        'file.save_conflict',
        'file.renamed',
        'file.deleted',
        'file.restored',
        'file.restored_version',
        'file.shared',
        'file.share_updated',
        'file.unshared',
        'figpulu.labels_saved',
        'figpulu.prototype_saved',
        'file.duplicated',
        'access.denied',
      ])
        expect(actions.has(a), a).toBe(true)
      for (const r of rows) expect(AUDIT_ACTIONS as readonly string[]).toContain(r.action)
      for (const r of rows.filter(r => r.action.startsWith('file.') || r.action.startsWith('figpulu.'))) {
        if (r.result === 'success') expect(r.entityType, r.action).toBe('design_file')
        const text = JSON.stringify(r.details)
        expect(text.length, r.action).toBeLessThan(1000)
        expect(text).not.toMatch(/"(content|data|bytes|document)"/)
        expect(text).not.toContain('Tombol Simpan')
        expect(text).not.toContain('figcraft","version"')
      }
    })

    it('shows a member the activity on files they own or that are shared with them, not others’', async () => {
      const id = await sharedFile('Audit Bersama')
      await save(owner, id, figcraft('audit-bersama'), 1)
      const hidden = (await create(stranger, 'Audit Rahasia')).body.data.file.id
      await save(stranger, hidden, figcraft('rahasia'), 1)
      const seen = async (who: Person) => (await (await routes.audit()).GET(request('GET', '/audit?limit=200', { cookie: who.cookie }))).json()
      const editorView = (await seen(editor)).data as { action: string; entityId: string | null; actorId: string; entityName: string | null }[]
      expect(editorView.some(r => r.entityId === id && r.action === 'file.saved' && r.actorId === owner.id)).toBe(true)
      // Entries about a file carry its current name, for the log screen.
      expect(editorView.find(r => r.entityId === id && r.action === 'file.saved')).toMatchObject({ entityName: 'Audit Bersama' })
      expect(editorView.some(r => r.entityId === id && r.action === 'file.shared')).toBe(true)
      expect(editorView.some(r => r.entityId === hidden)).toBe(false)
      const strangerView = (await seen(stranger)).data as { entityId: string | null }[]
      expect(strangerView.some(r => r.entityId === hidden)).toBe(true)
      expect(strangerView.some(r => r.entityId === id)).toBe(false)
      const adminView = (await seen(admin)).data as { entityId: string | null }[]
      expect(adminView.some(r => r.entityId === hidden)).toBe(true)
    })
  })
})
