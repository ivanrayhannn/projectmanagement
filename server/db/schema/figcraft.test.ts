import { createHash, randomBytes } from 'node:crypto'
import { eq, sql } from 'drizzle-orm'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { AUDIT_ACTIONS } from '../../domain/audit/actions'
import { createFirstAdmin, firstAdminFromEnv } from '../../domain/auth/firstAdmin'
import { verifyPassword } from '../../domain/auth/password'
import { demoDatabase, testDatabaseUrl } from '../../test/database'
import {
  auditLogs,
  designFiles,
  designFileVersions,
  figpuluLabelEdits,
  figpuluPrototypes,
  fileShares,
  importReports,
  sessions,
  users,
} from './index'

describe('first admin settings (no database)', () => {
  it('refuses to run without ADMIN_EMAIL and ADMIN_PASSWORD, with no default password', () => {
    expect(() => firstAdminFromEnv({})).toThrow('ADMIN_EMAIL and ADMIN_PASSWORD are not set')
    expect(() => firstAdminFromEnv({ ADMIN_EMAIL: 'a@b.co' })).toThrow('ADMIN_PASSWORD is not set')
    expect(() => firstAdminFromEnv({ ADMIN_EMAIL: 'nope', ADMIN_PASSWORD: 'long-enough-pass' })).toThrow('is not an email address')
    expect(() => firstAdminFromEnv({ ADMIN_EMAIL: 'a@b.co', ADMIN_PASSWORD: 'short' })).toThrow('at least 12')
    expect(firstAdminFromEnv({ ADMIN_EMAIL: ' Admin@Example.COM ', ADMIN_PASSWORD: 'long-enough-pass' })).toEqual({
      email: 'admin@example.com',
      password: 'long-enough-pass',
      name: 'Administrator',
    })
  })

  it('lists every audit action in the "area.verb" shape the database accepts', () => {
    for (const action of AUDIT_ACTIONS) expect(action).toMatch(/^[a-z][a-z_]*(\.[a-z][a-z_]*)+$/)
    expect(new Set(AUDIT_ACTIONS).size).toBe(AUDIT_ACTIONS.length)
  })
})

// Storage for FigCraft / Figpulu (migration 0009): sessions, design files and versions, shares,
// import reports, Figpulu overlays and the append-only audit log.
describe.skipIf(!testDatabaseUrl)('FigCraft storage schema', () => {
  let handle: Awaited<ReturnType<typeof demoDatabase>>
  let db: typeof handle.db
  let alice: string
  let bob: string

  // Postgres error code and constraint of a failed statement: 23505 unique, 23503 foreign key,
  // 23514 check, 23001 restrict (the audit trigger).
  async function failure(promise: Promise<unknown>) {
    try {
      await promise
    } catch (error) {
      const e = error as { code?: string; cause?: { code?: string; constraint?: string; message?: string } }
      return { code: e.cause?.code ?? e.code, constraint: e.cause?.constraint }
    }
    throw new Error('Expected the statement to fail')
  }

  const zip = (text: string) => {
    const content = Buffer.from(text)
    return { content, sizeBytes: content.length, sha256: createHash('sha256').update(content).digest('hex') }
  }

  async function fileWithVersion(ownerId = alice) {
    const [file] = await db.insert(designFiles).values({ ownerId, name: 'Checkout flow' }).returning()
    const [v1] = await db.insert(designFileVersions).values({ fileId: file.id, versionNo: 1, createdBy: ownerId, ...zip('v1') }).returning()
    await db.update(designFiles).set({ currentVersionId: v1.id }).where(eq(designFiles.id, file.id))
    return { file, v1 }
  }

  const count = async (table: Parameters<typeof db.$count>[0], where?: Parameters<typeof db.$count>[1]) => db.$count(table, where)

  beforeAll(async () => {
    handle = await demoDatabase()
    db = handle.db
    ;[alice, bob] = (await db.select({ id: users.id }).from(users).orderBy(users.email).limit(2)).map(u => u.id)
  })
  beforeEach(async () => {
    await db.execute(sql`truncate table design_files, sessions, audit_logs cascade`)
    await db.execute(sql`delete from users where email like '%@figcraft.test'`)
  })
  afterAll(async () => {
    await handle?.pool.end()
  })

  it('creates every table and the new users columns', async () => {
    const tables = await db.execute<{ table_name: string }>(sql`select table_name from information_schema.tables where table_schema = 'public'`)
    expect(tables.rows.map(r => r.table_name)).toEqual(
      expect.arrayContaining(['sessions', 'design_files', 'design_file_versions', 'file_shares', 'import_reports', 'figpulu_label_edits', 'figpulu_prototypes', 'audit_logs']),
    )
    const columns = await db.execute<{ column_name: string }>(sql`select column_name from information_schema.columns where table_name = 'users'`)
    expect(columns.rows.map(r => r.column_name)).toEqual(expect.arrayContaining(['is_active', 'last_login_at', 'password_changed_at', 'password_hash']))
  })

  it('keeps session tokens unique and stores only a SHA-256 hex', async () => {
    const tokenHash = createHash('sha256').update(randomBytes(32)).digest('hex')
    const expiresAt = new Date(Date.now() + 86_400_000)
    await db.insert(sessions).values({ userId: alice, tokenHash, expiresAt, ip: '127.0.0.1', userAgent: 'vitest' })
    expect(await failure(db.insert(sessions).values({ userId: bob, tokenHash, expiresAt }))).toEqual({ code: '23505', constraint: 'sessions_token_hash_uq' })
    expect(await failure(db.insert(sessions).values({ userId: bob, tokenHash: 'raw-token', expiresAt }))).toEqual({ code: '23514', constraint: 'sessions_token_hash_hex' })
  })

  it('numbers versions once per file, checks size and hash, and keeps current_version_id inside the file', async () => {
    const { file, v1 } = await fileWithVersion()
    expect(await failure(db.insert(designFileVersions).values({ fileId: file.id, versionNo: 1, createdBy: alice, ...zip('again') }))).toEqual({
      code: '23505',
      constraint: 'design_file_versions_no_uq',
    })
    expect(await failure(db.insert(designFileVersions).values({ fileId: file.id, versionNo: 2, createdBy: alice, ...zip('v2'), sizeBytes: 99 }))).toEqual({
      code: '23514',
      constraint: 'design_file_versions_size',
    })
    const [v2] = await db.insert(designFileVersions).values({ fileId: file.id, versionNo: 2, createdBy: alice, origin: 'restore', ...zip('v1') }).returning()
    expect(v2.content.toString()).toBe('v1')

    const other = await fileWithVersion()
    expect(await failure(db.update(designFiles).set({ currentVersionId: v1.id }).where(eq(designFiles.id, other.file.id)))).toEqual({
      code: '23503',
      constraint: 'design_files_current_version_fk',
    })
  })

  it('shares a file once per person and keeps one Figpulu overlay per file and person', async () => {
    const { file } = await fileWithVersion()
    await db.insert(fileShares).values({ fileId: file.id, userId: bob, role: 'viewer', createdBy: alice })
    expect(await failure(db.insert(fileShares).values({ fileId: file.id, userId: bob, role: 'editor', createdBy: alice }))).toEqual({ code: '23505', constraint: 'file_shares_pk' })

    await db.insert(figpuluLabelEdits).values({ fileId: file.id, userId: bob, data: { labels: {} } })
    expect(await failure(db.insert(figpuluLabelEdits).values({ fileId: file.id, userId: bob, data: {} }))).toEqual({ code: '23505', constraint: 'figpulu_label_edits_pk' })
    await db.insert(figpuluPrototypes).values({ fileId: file.id, userId: bob, data: { v: 2, links: [] } })
    expect(await failure(db.insert(figpuluPrototypes).values({ fileId: file.id, userId: alice, data: { links: [] } }))).toEqual({
      code: '23514',
      constraint: 'figpulu_prototypes_data_versioned',
    })
  })

  it('soft delete keeps everything; a hard delete takes versions, shares, reports and overlays but not the audit log', async () => {
    const { file, v1 } = await fileWithVersion()
    await db.insert(fileShares).values({ fileId: file.id, userId: bob, role: 'editor', createdBy: alice })
    await db.insert(importReports).values({ fileId: file.id, versionId: v1.id, sourceFilename: 'app.fig', sourceFormat: 'fig', sourceSize: 1234, warnings: [{ part: 'effects' }], createdBy: alice })
    await db.insert(figpuluLabelEdits).values({ fileId: file.id, userId: bob, data: {} })
    await db.insert(figpuluPrototypes).values({ fileId: file.id, userId: bob, data: { v: 2 } })
    await db.insert(auditLogs).values({ actorUserId: alice, action: 'file.deleted', entityType: 'design_file', entityId: file.id })

    await db.update(designFiles).set({ deletedAt: new Date() }).where(eq(designFiles.id, file.id))
    expect(await count(designFileVersions, eq(designFileVersions.fileId, file.id))).toBe(1)
    expect(await count(fileShares, eq(fileShares.fileId, file.id))).toBe(1)

    await db.delete(designFiles).where(eq(designFiles.id, file.id))
    for (const table of [designFileVersions, fileShares, importReports, figpuluLabelEdits, figpuluPrototypes]) expect(await count(table)).toBe(0)
    expect(await count(auditLogs, eq(auditLogs.entityId, file.id))).toBe(1)
  })

  it('ends sessions with their person, and refuses to delete a person who owns files', async () => {
    const [carol] = await db.insert(users).values({ name: 'Carol', email: 'carol@figcraft.test' }).returning()
    await db.insert(sessions).values({ userId: carol.id, tokenHash: 'a'.repeat(64), expiresAt: new Date(Date.now() + 60_000) })
    await db.delete(users).where(eq(users.id, carol.id))
    expect(await count(sessions)).toBe(0)

    const [dave] = await db.insert(users).values({ name: 'Dave', email: 'dave@figcraft.test' }).returning()
    const { file } = await fileWithVersion(dave.id)
    expect(await failure(db.delete(users).where(eq(users.id, dave.id)))).toEqual({ code: '23503', constraint: 'design_file_versions_created_by_users_id_fk' })
    expect(await count(designFiles, eq(designFiles.id, file.id))).toBe(1)
  })

  it('keeps the audit log append-only: UPDATE and DELETE are refused', async () => {
    const [entry] = await db
      .insert(auditLogs)
      .values({ action: 'auth.login_failed', result: 'failure', ip: '10.0.0.1', details: { email: 'who@example.com' } })
      .returning()
    expect(entry.id).toBeGreaterThan(0)
    expect(entry.actorUserId).toBeNull()
    expect(await failure(db.update(auditLogs).set({ result: 'success' }).where(eq(auditLogs.id, entry.id)))).toMatchObject({ code: '23001' })
    expect(await failure(db.delete(auditLogs).where(eq(auditLogs.id, entry.id)))).toMatchObject({ code: '23001' })
    expect(await failure(db.insert(auditLogs).values({ action: 'Login' }))).toEqual({ code: '23514', constraint: 'audit_logs_action_format' })
    expect(await failure(db.insert(auditLogs).values({ action: 'file.opened', entityType: 'design_file' }))).toEqual({ code: '23514', constraint: 'audit_logs_entity_pair' })
    expect(await count(auditLogs)).toBe(1)
  })

  it('creates the first admin once with an argon2id hash and logs it', async () => {
    const input = { email: 'admin@figcraft.test', password: 'correct horse battery', name: 'Admin' }
    const first = await createFirstAdmin(db, input)
    expect(first.created).toBe(true)
    const [admin] = await db.select().from(users).where(eq(users.id, first.id))
    expect(admin).toMatchObject({ globalRole: 'admin', isActive: true })
    expect(admin.passwordHash).toMatch(/^\$argon2id\$/)
    expect(admin.passwordChangedAt).toBeInstanceOf(Date)
    expect(await verifyPassword(admin.passwordHash!, input.password)).toBe(true)
    expect(await verifyPassword(admin.passwordHash!, 'wrong password')).toBe(false)

    const again = await createFirstAdmin(db, { ...input, password: 'another password!' })
    expect(again).toMatchObject({ created: false, id: first.id })
    const [unchanged] = await db.select({ passwordHash: users.passwordHash }).from(users).where(eq(users.id, first.id))
    expect(unchanged.passwordHash).toBe(admin.passwordHash)
    expect(await db.select({ action: auditLogs.action, entityId: auditLogs.entityId }).from(auditLogs)).toEqual([{ action: 'user.created', entityId: first.id }])
  })
})
