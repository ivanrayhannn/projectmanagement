import { randomBytes } from 'node:crypto'
import { and, desc, eq, sql } from 'drizzle-orm'
import { NextRequest } from 'next/server'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { auditLogs, designFiles, designFileVersions, fileShares, sessions, users } from '../../../db/schema'
import { clientIp, scrubDetails } from '../../../domain/audit/record'
import { createFirstAdmin } from '../../../domain/auth/firstAdmin'
import { loginLockout } from '../../../domain/auth/login'
import { hashPassword } from '../../../domain/auth/password'
import { passwordChangeLockout } from '../../../domain/auth/users'
import { describeBrowser, hashToken, SESSION_TOUCH_MS } from '../../../domain/auth/sessions'
import { csrfRefusal, SESSION_COOKIE } from '../../../http/studio'
import { demoDatabase, testDatabaseUrl } from '../../../test/database'

// Passwords are made at run time so no password is written in the repository.
const secret = () => `pw-${randomBytes(12).toString('base64url')}`
// These tests send x-forwarded-for as a trusted proxy would; the API believes it only with TRUST_PROXY=1.
const trustProxyBefore = process.env.TRUST_PROXY
const BASE = 'http://localhost/api/studio'
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36'

type Opts = { body?: unknown; cookie?: string; ip?: string; origin?: string | null; xrw?: boolean; https?: boolean; raw?: string }

function request(method: string, path: string, opts: Opts = {}) {
  const headers = new Headers({ 'user-agent': UA, 'x-forwarded-for': `${opts.ip ?? '198.51.100.7'}, 10.0.0.1` })
  const base = opts.https ? BASE.replace('http:', 'https:') : BASE
  if (opts.origin !== null && method !== 'GET') headers.set('origin', opts.origin ?? new URL(base).origin)
  if (opts.xrw) headers.set('x-requested-with', 'XMLHttpRequest')
  if (opts.cookie) headers.set('cookie', `${SESSION_COOKIE}=${opts.cookie}`)
  const body = opts.raw ?? (opts.body === undefined ? undefined : JSON.stringify(opts.body))
  if (body) headers.set('content-type', 'application/json')
  return new NextRequest(`${base}${path}`, { method, headers, body })
}

const params = (id: string) => ({ params: Promise.resolve({ id }) })
const json = async (response: Response) => ({ status: response.status, body: await response.json(), response })
const tokenOf = (response: Response) => response.headers.getSetCookie().find(c => c.startsWith(`${SESSION_COOKIE}=`))?.split(';')[0].split('=')[1] ?? ''

const routes = {
  login: () => import('./auth/login/route'),
  logout: () => import('./auth/logout/route'),
  logoutAll: () => import('./auth/logout-all/route'),
  me: () => import('./auth/me/route'),
  password: () => import('./auth/password/route'),
  sessions: () => import('./auth/sessions/route'),
  session: () => import('./auth/sessions/[id]/route'),
  users: () => import('./users/route'),
  user: () => import('./users/[id]/route'),
  reset: () => import('./users/[id]/reset-password/route'),
  audit: () => import('./audit/route'),
}

async function login(email: string, password: string, opts: Opts = {}) {
  return json(await (await routes.login()).POST(request('POST', '/auth/login', { ...opts, body: { email, password } })))
}
const me = async (cookie?: string) => json(await (await routes.me()).GET(request('GET', '/auth/me', { cookie })))

describe('studio helpers (no database)', () => {
  it('ignores x-forwarded-for and x-real-ip unless TRUST_PROXY=1', () => {
    const h = (v: Record<string, string>) => ({ headers: new Headers(v) })
    const saved = process.env.TRUST_PROXY
    try {
      delete process.env.TRUST_PROXY
      expect(clientIp(h({ 'x-forwarded-for': '203.0.113.9', 'x-real-ip': '192.0.2.4' }))).toBeNull()
      process.env.TRUST_PROXY = 'true'
      expect(clientIp(h({ 'x-forwarded-for': '203.0.113.9' }))).toBeNull()
      process.env.TRUST_PROXY = '1'
      expect(clientIp(h({ 'x-forwarded-for': '203.0.113.9' }))).toBe('203.0.113.9')
    } finally {
      if (saved === undefined) delete process.env.TRUST_PROXY
      else process.env.TRUST_PROXY = saved
    }
  })

  it('behind a trusted proxy, takes the first x-forwarded-for address and ignores values that are not addresses', () => {
    process.env.TRUST_PROXY = '1'
    const h = (v: Record<string, string>) => ({ headers: new Headers(v) })
    expect(clientIp(h({ 'x-forwarded-for': '203.0.113.9, 10.0.0.1' }))).toBe('203.0.113.9')
    expect(clientIp(h({ 'x-forwarded-for': '[2001:db8::1]:443' }))).toBe('2001:db8::1')
    expect(clientIp(h({ 'x-forwarded-for': 'not-an-ip', 'x-real-ip': '192.0.2.4' }))).toBe('192.0.2.4')
    expect(clientIp(h({}))).toBeNull()
    if (trustProxyBefore === undefined) delete process.env.TRUST_PROXY
    else process.env.TRUST_PROXY = trustProxyBefore
  })

  it('drops secret-looking keys from audit details at any depth', () => {
    expect(scrubDetails({ email: 'a@b.co', password: 'x', nested: { newPassword: 'y', token: 'z', ok: 1 }, list: [{ secret: 1, n: 2 }] })).toEqual({
      email: 'a@b.co',
      nested: { ok: 1 },
      list: [{ n: 2 }],
    })
  })

  it('accepts a same-origin Origin or X-Requested-With and refuses the rest', () => {
    expect(csrfRefusal(request('GET', '/auth/me'))).toBeNull()
    expect(csrfRefusal(request('POST', '/auth/logout'))).toBeNull()
    expect(csrfRefusal(request('POST', '/auth/logout', { origin: null, xrw: true }))).toBeNull()
    expect(csrfRefusal(request('POST', '/auth/logout', { origin: null }))).toBe('origin_missing')
    expect(csrfRefusal(request('POST', '/auth/logout', { origin: 'https://evil.example' }))).toBe('origin_mismatch')
    expect(csrfRefusal(request('POST', '/auth/logout', { origin: 'https://evil.example', xrw: true }))).toBe('origin_mismatch')
  })

  it('names the browser and system of a user agent', () => {
    expect(describeBrowser(UA)).toBe('Chrome di Windows')
    expect(describeBrowser(null)).toBe('Tidak diketahui')
  })
})

describe.skipIf(!testDatabaseUrl)('/api/studio auth, users and audit', () => {
  let handle: Awaited<ReturnType<typeof demoDatabase>>
  let db: typeof handle.db
  const adminEmail = 'studio.admin@test.local'
  let adminPassword: string
  let adminId: string
  let adminCookie: string

  // A member with a known password, signed in.
  async function member(name: string, opts: { active?: boolean } = {}) {
    const password = secret()
    const email = `${name}@test.local`
    const [row] = await db
      .insert(users)
      .values({ name, email, globalRole: 'member', passwordHash: await hashPassword(password), isActive: opts.active ?? true })
      .returning({ id: users.id })
    return { id: row.id, email, password }
  }
  const lastAudit = async (action: string) => (await db.select().from(auditLogs).where(eq(auditLogs.action, action)).orderBy(desc(auditLogs.id)).limit(1))[0]
  const allAuditText = async () => JSON.stringify(await db.select().from(auditLogs))

  beforeAll(async () => {
    process.env.TRUST_PROXY = '1'
    handle = await demoDatabase()
    db = handle.db
    process.env.DATABASE_URL = testDatabaseUrl
    adminPassword = secret()
    adminId = (await createFirstAdmin(db, { email: adminEmail, password: adminPassword, name: 'Studio Admin' })).id
    const signedIn = await login(adminEmail, adminPassword, { ip: '192.0.2.1' })
    adminCookie = tokenOf(signedIn.response)
  })
  afterAll(async () => {
    await handle?.pool.end()
    if (trustProxyBefore === undefined) delete process.env.TRUST_PROXY
    else process.env.TRUST_PROXY = trustProxyBefore
  })

  describe('login', () => {
    it('signs in, sets an httpOnly SameSite=Lax cookie for 7 days and stores only the token hash', async () => {
      const m = await member('login.ok')
      const { status, body, response } = await login(m.email.toUpperCase(), m.password, { ip: '192.0.2.10' })
      expect(status).toBe(200)
      expect(body.data.user).toMatchObject({ id: m.id, email: m.email, role: 'member', mustChangePassword: false })
      const cookie = response.headers.getSetCookie().find(c => c.startsWith(`${SESSION_COOKIE}=`))!
      expect(cookie).toMatch(/HttpOnly/i)
      expect(cookie).toMatch(/SameSite=Lax/i)
      expect(cookie).toMatch(/Path=\//)
      expect(cookie).toMatch(/Max-Age=604800/)
      expect(cookie).not.toMatch(/Secure/i)
      const token = tokenOf(response)
      expect(Buffer.from(token, 'base64url')).toHaveLength(32)
      const rows = await db.select().from(sessions).where(eq(sessions.userId, m.id))
      expect(rows).toHaveLength(1)
      expect(rows[0].tokenHash).toBe(hashToken(token))
      expect(JSON.stringify(rows)).not.toContain(token)
      expect(rows[0].expiresAt.getTime() - rows[0].createdAt.getTime()).toBe(7 * 24 * 3600 * 1000)
      const [person] = await db.select({ lastLoginAt: users.lastLoginAt }).from(users).where(eq(users.id, m.id))
      expect(person.lastLoginAt).not.toBeNull()
      const entry = await lastAudit('auth.login')
      expect(entry).toMatchObject({ actorUserId: m.id, sessionId: rows[0].id, result: 'success', userAgent: UA })
      expect(entry.ip).toBe('192.0.2.10')
      expect((await me(token)).body.data.user.id).toBe(m.id)
    })

    it('marks the cookie Secure over https', async () => {
      const m = await member('login.https')
      const { response } = await login(m.email, m.password, { https: true, ip: '192.0.2.11' })
      expect(response.headers.getSetCookie().join()).toMatch(/Secure/i)
    })

    it('answers a wrong password and an unknown email with the same message, and logs both', async () => {
      const m = await member('login.wrong')
      const wrong = await login(m.email, 'not-the-password', { ip: '192.0.2.12' })
      const unknown = await login('nobody@test.local', 'whatever-password', { ip: '192.0.2.12' })
      expect(wrong.status).toBe(401)
      expect(unknown.status).toBe(401)
      expect(wrong.body.error.message).toBe('Email atau password salah.')
      expect(unknown.body.error.message).toBe(wrong.body.error.message)
      expect(tokenOf(wrong.response)).toBe('')
      const failed = await db.select().from(auditLogs).where(eq(auditLogs.action, 'auth.login_failed')).orderBy(desc(auditLogs.id)).limit(2)
      expect(failed[0]).toMatchObject({ actorUserId: null, result: 'failure', details: { email: 'nobody@test.local', reason: 'unknown_email' } })
      expect(failed[1]).toMatchObject({ actorUserId: m.id, details: { email: m.email, reason: 'wrong_password' } })
      expect(await allAuditText()).not.toContain('not-the-password')
      expect(await allAuditText()).not.toContain('whatever-password')
    })

    it('refuses a deactivated person with its own message, only after the right password', async () => {
      const m = await member('login.inactive', { active: false })
      expect((await login(m.email, 'wrong-password-here', { ip: '192.0.2.13' })).status).toBe(401)
      const { status, body } = await login(m.email, m.password, { ip: '192.0.2.13' })
      expect(status).toBe(403)
      expect(body.error.code).toBe('account_inactive')
      expect(await db.select().from(sessions).where(eq(sessions.userId, m.id))).toHaveLength(0)
      expect((await lastAudit('auth.login_failed')).details).toEqual({ email: m.email, reason: 'inactive' })
    })

    it('locks the email and IP for 15 minutes after 5 failures, with Retry-After, even for the right password', async () => {
      const m = await member('login.limit')
      for (let i = 0; i < 5; i++) expect((await login(m.email, `wrong-${i}-password`, { ip: '192.0.2.14' })).status).toBe(401)
      const locked = await login(m.email, m.password, { ip: '192.0.2.14' })
      expect(locked.status).toBe(429)
      expect(locked.body.error.code).toBe('too_many_attempts')
      expect(Number(locked.response.headers.get('retry-after'))).toBeGreaterThan(14 * 60)
      expect(await lastAudit('auth.login_rate_limited')).toMatchObject({ result: 'denied', details: { email: m.email } })
      // Another IP for the same email is not locked.
      expect((await login(m.email, m.password, { ip: '192.0.2.15' })).status).toBe(200)
      // The failures stop counting once they are 15 minutes old.
      expect(await loginLockout(db, m.email, '192.0.2.14')).not.toBeNull()
      expect(await loginLockout(db, m.email, '192.0.2.14', new Date(Date.now() + 15 * 60_000 + 1000))).toBeNull()
    })

    it('validates the body and refuses a cross-site login (CSRF), logged as denied', async () => {
      expect((await json(await (await routes.login()).POST(request('POST', '/auth/login', { raw: 'nope' })))).status).toBe(400)
      expect((await login('', '')).status).toBe(400)
      const csrf = await login(adminEmail, adminPassword, { origin: 'https://evil.example' })
      expect(csrf.status).toBe(403)
      expect(csrf.body.error.code).toBe('csrf')
      expect(await lastAudit('access.denied')).toMatchObject({ result: 'denied', details: { reason: 'csrf_origin_mismatch', path: '/api/studio/auth/login' } })
    })
  })

  describe('session', () => {
    it('answers 401 without a session or with an unknown token', async () => {
      expect((await me()).status).toBe(401)
      expect((await me('made-up-token')).status).toBe(401)
      // ?optional=1 asks without failing: 200 with no user.
      const probe = await json(await (await routes.me()).GET(request('GET', '/auth/me?optional=1', { cookie: 'made-up-token' })))
      expect(probe.status).toBe(200)
      expect(probe.body).toEqual({ data: null })
    })

    it('moves the expiry forward at most every 5 minutes and sends the cookie again', async () => {
      const m = await member('session.roll')
      const token = tokenOf((await login(m.email, m.password, { ip: '192.0.2.20' })).response)
      const first = await me(token)
      expect(first.response.headers.getSetCookie()).toHaveLength(0)
      const old = new Date(Date.now() - SESSION_TOUCH_MS - 1000)
      await db.update(sessions).set({ lastSeenAt: old, expiresAt: new Date(Date.now() + 3600_000) }).where(eq(sessions.tokenHash, hashToken(token)))
      const second = await me(token)
      expect(tokenOf(second.response)).toBe(token)
      const [row] = await db.select().from(sessions).where(eq(sessions.tokenHash, hashToken(token)))
      expect(row.lastSeenAt.getTime()).toBeGreaterThan(old.getTime())
      expect(row.expiresAt.getTime()).toBeGreaterThan(Date.now() + 6 * 24 * 3600 * 1000)
    })

    it('ends an expired session', async () => {
      const m = await member('session.expired')
      const token = tokenOf((await login(m.email, m.password, { ip: '192.0.2.21' })).response)
      await db.update(sessions).set({ createdAt: new Date(Date.now() - 8 * 86400_000), expiresAt: new Date(Date.now() - 1000) }).where(eq(sessions.tokenHash, hashToken(token)))
      expect((await me(token)).status).toBe(401)
    })

    it('logs out this session only, clearing the cookie', async () => {
      const m = await member('session.logout')
      const a = tokenOf((await login(m.email, m.password, { ip: '192.0.2.22' })).response)
      const b = tokenOf((await login(m.email, m.password, { ip: '192.0.2.22' })).response)
      const out = await json(await (await routes.logout()).POST(request('POST', '/auth/logout', { cookie: a })))
      expect(out.status).toBe(200)
      expect(out.response.headers.getSetCookie().join()).toMatch(new RegExp(`${SESSION_COOKIE}=;.*Max-Age=0`))
      expect((await me(a)).status).toBe(401)
      expect((await me(b)).status).toBe(200)
      expect(await lastAudit('auth.logout')).toMatchObject({ actorUserId: m.id, result: 'success' })
    })

    it('logs out every session with logout-all', async () => {
      const m = await member('session.all')
      const a = tokenOf((await login(m.email, m.password, { ip: '192.0.2.23' })).response)
      const b = tokenOf((await login(m.email, m.password, { ip: '192.0.2.23' })).response)
      const out = await json(await (await routes.logoutAll()).POST(request('POST', '/auth/logout-all', { cookie: a })))
      expect(out.body.data.revokedSessions).toBe(2)
      expect((await me(a)).status).toBe(401)
      expect((await me(b)).status).toBe(401)
      expect(await lastAudit('auth.logout_all')).toMatchObject({ actorUserId: m.id, details: { revokedSessions: 2 } })
    })

    it('refuses a sign-out without Origin or X-Requested-With (CSRF) and keeps the session', async () => {
      const m = await member('session.csrf')
      const token = tokenOf((await login(m.email, m.password, { ip: '192.0.2.24' })).response)
      const refused = await json(await (await routes.logout()).POST(request('POST', '/auth/logout', { cookie: token, origin: null })))
      expect(refused.status).toBe(403)
      expect(await lastAudit('access.denied')).toMatchObject({ actorUserId: m.id, result: 'denied', details: { reason: 'csrf_origin_missing' } })
      expect((await me(token)).status).toBe(200)
      const allowed = await (await routes.logout()).POST(request('POST', '/auth/logout', { cookie: token, origin: null, xrw: true }))
      expect(allowed.status).toBe(200)
    })

    it('lists the live sessions and revokes one of them, but not someone else’s', async () => {
      const m = await member('session.list')
      const other = await member('session.other')
      const a = tokenOf((await login(m.email, m.password, { ip: '192.0.2.25' })).response)
      const b = tokenOf((await login(m.email, m.password, { ip: '192.0.2.26' })).response)
      const o = tokenOf((await login(other.email, other.password, { ip: '192.0.2.27' })).response)
      const list = await json(await (await routes.sessions()).GET(request('GET', '/auth/sessions', { cookie: a })))
      expect(list.body.data).toHaveLength(2)
      const current = list.body.data.find((s: { current: boolean }) => s.current)
      const second = list.body.data.find((s: { current: boolean }) => !s.current)
      expect(current).toMatchObject({ browser: 'Chrome di Windows', ip: '192.0.2.25' })
      expect(second.ip).toBe('192.0.2.26')
      const [otherSession] = await db.select({ id: sessions.id }).from(sessions).where(eq(sessions.tokenHash, hashToken(o)))
      const del = (id: string) => (async () => json(await (await routes.session()).DELETE(request('DELETE', `/auth/sessions/${id}`, { cookie: a }), params(id))))()
      expect((await del(otherSession.id)).status).toBe(404)
      expect((await me(o)).status).toBe(200)
      expect((await del(second.id)).status).toBe(200)
      expect((await me(b)).status).toBe(401)
      expect(await lastAudit('session.revoked')).toMatchObject({ actorUserId: m.id, entityType: 'session', entityId: second.id })
      expect((await del(second.id)).status).toBe(404)
    })
  })

  describe('password change', () => {
    const change = async (cookie: string, body: unknown) => json(await (await routes.password()).POST(request('POST', '/auth/password', { cookie, body })))

    it('changes the password, ends the other sessions and keeps this one', async () => {
      const m = await member('password.change')
      const a = tokenOf((await login(m.email, m.password, { ip: '192.0.2.30' })).response)
      const b = tokenOf((await login(m.email, m.password, { ip: '192.0.2.30' })).response)
      const next = secret()
      expect((await change(a, { current: 'wrong-current-pw', new: next })).body.error.fields.current).toBe('Password saat ini salah.')
      expect(await lastAudit('auth.password_change_failed')).toMatchObject({ actorUserId: m.id, result: 'failure', details: { reason: 'wrong_current' } })
      expect((await change(a, { current: m.password, new: 'short' })).status).toBe(400)
      expect((await change(a, { current: m.password, new: m.password })).status).toBe(422)
      const done = await change(a, { current: m.password, new: next })
      expect(done.body.data).toEqual({ changed: true, revokedSessions: 1 })
      expect((await me(a)).status).toBe(200)
      expect((await me(b)).status).toBe(401)
      const [row] = await db.select({ at: users.passwordChangedAt }).from(users).where(eq(users.id, m.id))
      expect(row.at).not.toBeNull()
      expect((await login(m.email, m.password, { ip: '192.0.2.31' })).status).toBe(401)
      expect((await login(m.email, next, { ip: '192.0.2.31' })).status).toBe(200)
      expect(await lastAudit('auth.password_changed')).toMatchObject({ result: 'success', details: { revokedSessions: 1 } })
      const text = await allAuditText()
      expect(text).not.toContain(next)
      expect(text).not.toContain(m.password)
    })

    it('refuses further tries for 15 minutes after 5 wrong current passwords, even with the right one', async () => {
      const m = await member('password.limit')
      const a = tokenOf((await login(m.email, m.password, { ip: '192.0.2.32' })).response)
      for (let i = 0; i < 5; i++) expect((await change(a, { current: `wrong-${i}`, new: secret() })).status).toBe(422)
      const blocked = await change(a, { current: m.password, new: secret() })
      expect(blocked.status).toBe(429)
      expect(blocked.body.error.code).toBe('too_many_attempts')
      expect(Number(blocked.response.headers.get('retry-after'))).toBeGreaterThan(14 * 60)
      expect(await lastAudit('auth.password_change_failed')).toMatchObject({ actorUserId: m.id, result: 'denied', details: { reason: 'rate_limited' } })
      const failures = await db
        .select()
        .from(auditLogs)
        .where(and(eq(auditLogs.actorUserId, m.id), eq(auditLogs.action, 'auth.password_change_failed'), eq(auditLogs.result, 'failure')))
      expect(failures).toHaveLength(5)
      expect(await passwordChangeLockout(db, m.id, new Date(Date.now() + 16 * 60 * 1000))).toBeNull()
      // Another person is not affected.
      const other = await member('password.limit.other')
      const b = tokenOf((await login(other.email, other.password, { ip: '192.0.2.32' })).response)
      expect((await change(b, { current: other.password, new: secret() })).status).toBe(200)
    })
  })

  describe('user management', () => {
    const createUser = async (body: unknown, cookie = adminCookie) => json(await (await routes.users()).POST(request('POST', '/users', { cookie, body })))
    const patch = async (id: string, body: unknown, cookie = adminCookie) => json(await (await routes.user()).PATCH(request('PATCH', `/users/${id}`, { cookie, body }), params(id)))
    const reset = async (id: string, cookie = adminCookie) => json(await (await routes.reset()).POST(request('POST', `/users/${id}/reset-password`, { cookie }), params(id)))

    it('creates a person with a temporary password that must be changed at first sign-in', async () => {
      const made = await createUser({ name: 'Nina Baru', email: 'Nina.Baru@Test.local', role: 'pm' })
      expect(made.status).toBe(201)
      expect(made.body.data.user).toMatchObject({ name: 'Nina Baru', email: 'nina.baru@test.local', role: 'pm', isActive: true, mustChangePassword: true })
      const temp: string = made.body.data.temporaryPassword
      expect(temp.length).toBeGreaterThanOrEqual(12)
      const [row] = await db.select({ hash: users.passwordHash }).from(users).where(eq(users.id, made.body.data.user.id))
      expect(row.hash).toMatch(/^\$argon2id\$/)
      expect(await lastAudit('user.created')).toMatchObject({ actorUserId: adminId, entityId: made.body.data.user.id, details: { email: 'nina.baru@test.local', role: 'pm' } })
      expect(await allAuditText()).not.toContain(temp)
      expect((await createUser({ name: 'Dup', email: 'nina.baru@test.local', role: 'member' })).status).toBe(409)
      expect((await createUser({ name: 'X', email: 'not-an-email', role: 'member' })).status).toBe(400)
      expect((await createUser({ name: 'X', email: 'x@test.local', role: 'boss' })).status).toBe(400)

      const signedIn = await login('nina.baru@test.local', temp, { ip: '192.0.2.40' })
      expect(signedIn.body.data.user.mustChangePassword).toBe(true)
      const token = tokenOf(signedIn.response)
      expect((await me(token)).status).toBe(200)
      const blocked = await json(await (await routes.audit()).GET(request('GET', '/audit', { cookie: token })))
      expect(blocked.status).toBe(403)
      expect(blocked.body.error.code).toBe('password_change_required')
      expect(await lastAudit('access.denied')).toMatchObject({ actorUserId: made.body.data.user.id, details: { reason: 'password_change_required' } })
      const own = secret()
      expect((await json(await (await routes.password()).POST(request('POST', '/auth/password', { cookie: token, body: { current: temp, new: own } })))).status).toBe(200)
      expect((await me(token)).body.data.user.mustChangePassword).toBe(false)
      expect((await json(await (await routes.audit()).GET(request('GET', '/audit', { cookie: token })))).status).toBe(200)
    })

    it('refuses non-admins with 403 and logs the refusal', async () => {
      const m = await member('users.nonadmin')
      const token = tokenOf((await login(m.email, m.password, { ip: '192.0.2.41' })).response)
      const list = await json(await (await routes.users()).GET(request('GET', '/users', { cookie: token })))
      expect(list.status).toBe(403)
      expect(await lastAudit('access.denied')).toMatchObject({ actorUserId: m.id, result: 'denied', details: { reason: 'admin_only', method: 'GET', path: '/api/studio/users' } })
      expect((await createUser({ name: 'Y', email: 'y@test.local', role: 'admin' }, token)).status).toBe(403)
      expect((await patch(m.id, { role: 'admin' }, token)).status).toBe(403)
      expect((await reset(adminId, token)).status).toBe(403)
      const [row] = await db.select({ role: users.globalRole }).from(users).where(eq(users.id, m.id))
      expect(row.role).toBe('member')
      const everyone = (await json(await (await routes.users()).GET(request('GET', '/users', { cookie: adminCookie })))).body.data
      expect(everyone.length).toBeGreaterThan(5)
      // Each row carries how many design files the person owns, for Kelola user.
      expect(everyone.every((u: { fileCount: unknown }) => typeof u.fileCount === 'number')).toBe(true)
      const [{ n }] = (await handle.pool.query("select count(*)::int n from design_files where owner_id = $1 and deleted_at is null", [adminId])).rows
      expect(everyone.find((u: { id: string }) => u.id === adminId).fileCount).toBe(n)
    })

    it('edits a person, and deactivating ends their sessions', async () => {
      const m = await member('users.edit')
      const token = tokenOf((await login(m.email, m.password, { ip: '192.0.2.42' })).response)
      const renamed = await patch(m.id, { name: 'Users Edit Baru', role: 'vendor' })
      expect(renamed.body.data.user).toMatchObject({ name: 'Users Edit Baru', role: 'vendor' })
      expect(await lastAudit('user.updated')).toMatchObject({ entityId: m.id, details: { changes: { name: { from: 'users.edit', to: 'Users Edit Baru' }, role: { from: 'member', to: 'vendor' } } } })
      expect((await me(token)).body.data.user.role).toBe('vendor')
      const off = await patch(m.id, { isActive: false })
      expect(off.body.data).toMatchObject({ user: { isActive: false }, revokedSessions: 1 })
      expect((await me(token)).status).toBe(401)
      expect(await lastAudit('user.deactivated')).toMatchObject({ actorUserId: adminId, entityId: m.id, details: { revokedSessions: 1 } })
      expect((await login(m.email, m.password, { ip: '192.0.2.42' })).status).toBe(403)
      expect((await patch(m.id, {})).status).toBe(400)
      expect((await patch(crypto.randomUUID(), { name: 'Z' })).status).toBe(404)
      expect((await patch('not-a-uuid', { name: 'Z' })).status).toBe(404)
    })

    it('never lets an admin deactivate themselves or remove the last admin', async () => {
      const self = await patch(adminId, { isActive: false })
      expect(self.status).toBe(409)
      expect(self.body.error.code).toBe('self_deactivation')
      const [{ n }] = await db.select({ n: sql<number>`count(*)::int` }).from(users).where(and(eq(users.globalRole, 'admin'), eq(users.isActive, true)))
      // The demo portfolio has admins of its own: demote them so the studio admin is the last.
      if (n > 1) await db.update(users).set({ globalRole: 'member' }).where(and(eq(users.globalRole, 'admin'), sql`${users.id} <> ${adminId}`))
      const demote = await patch(adminId, { role: 'member' })
      expect(demote.status).toBe(409)
      expect(demote.body.error.code).toBe('last_admin')
      const second = await member('users.second.admin')
      await patch(second.id, { role: 'admin' })
      expect((await patch(second.id, { isActive: false })).status).toBe(200)
      expect((await patch(adminId, { role: 'member' })).status).toBe(409)
    })

    it('resets a password: new temporary password, sessions ended, change required', async () => {
      const m = await member('users.reset')
      const token = tokenOf((await login(m.email, m.password, { ip: '192.0.2.43' })).response)
      const done = await reset(m.id)
      expect(done.status).toBe(200)
      const temp: string = done.body.data.temporaryPassword
      expect(done.body.data).toMatchObject({ revokedSessions: 1, user: { mustChangePassword: true } })
      expect((await me(token)).status).toBe(401)
      expect((await login(m.email, m.password, { ip: '192.0.2.43' })).status).toBe(401)
      expect((await login(m.email, temp, { ip: '192.0.2.44' })).body.data.user.mustChangePassword).toBe(true)
      expect(await lastAudit('user.password_reset')).toMatchObject({ actorUserId: adminId, entityId: m.id, details: { email: m.email, revokedSessions: 1 } })
      expect(await allAuditText()).not.toContain(temp)
      expect((await reset(crypto.randomUUID())).status).toBe(404)
    })
  })

  describe('audit log', () => {
    const audit = async (query: string, cookie = adminCookie) => json(await (await routes.audit()).GET(request('GET', `/audit${query}`, { cookie })))

    it('filters by actor, action, entity and result, and pages with a cursor', async () => {
      const m = await member('audit.filters')
      await login(m.email, 'wrong-for-audit', { ip: '192.0.2.50' })
      await login(m.email, m.password, { ip: '192.0.2.50' })
      const mine = await audit(`?actor=${m.id}`)
      expect(mine.body.data.map((e: { action: string }) => e.action)).toEqual(['auth.login', 'auth.login_failed'])
      expect(mine.body.data[0]).toMatchObject({ actorEmail: m.email, actorName: 'audit.filters', ip: '192.0.2.50' })
      expect((await audit(`?actor=${m.id}&result=failure`)).body.data).toHaveLength(1)
      expect((await audit(`?entity_type=user&entity_id=${m.id}&action=auth.login_failed`)).body.data).toHaveLength(1)
      expect((await audit('?action=auth.login,auth.logout&limit=200')).body.data.every((e: { action: string }) => ['auth.login', 'auth.logout'].includes(e.action))).toBe(true)
      const future = new Date(Date.now() + 86400_000).toISOString()
      expect((await audit(`?from=${future}`)).body.data).toHaveLength(0)
      expect((await audit(`?to=2000-01-01`)).body.data).toHaveLength(0)

      const page1 = await audit('?limit=3')
      expect(page1.body.data).toHaveLength(3)
      const page2 = await audit(`?limit=3&cursor=${page1.body.nextCursor}`)
      expect(page2.body.data[0].id).toBeLessThan(page1.body.data[2].id)
      // total counts every matching entry, not just the page; the cursor does not change it.
      expect(page1.body.total).toBeGreaterThan(3)
      expect(page2.body.total).toBe(page1.body.total)
      expect((await audit(`?actor=${m.id}&result=failure`)).body.total).toBe(1)
      expect((await audit('?limit=500')).status).toBe(400)
      expect((await audit('?from=yesterday')).status).toBe(400)
      expect((await audit('?bogus=1')).status).toBe(400)
    })

    it('exports CSV with the filters applied, and logs the export', async () => {
      const m = await member('audit.csv')
      await login(m.email, m.password, { ip: '192.0.2.51' })
      const response = await (await routes.audit()).GET(request('GET', `/audit?format=csv&actor=${m.id}`, { cookie: adminCookie }))
      expect(response.headers.get('content-type')).toMatch(/text\/csv/)
      expect(response.headers.get('content-disposition')).toMatch(/attachment; filename="audit-log-/)
      const text = (await response.text()).replace(/^\uFEFF/, '')
      const lines = text.trim().split('\r\n')
      expect(lines[0]).toBe('id,occurred_at,actor_id,actor_name,actor_email,session_id,action,entity_type,entity_id,result,ip,user_agent,details')
      expect(lines).toHaveLength(2)
      expect(lines[1]).toContain(',auth.login,session,')
      expect(lines[1]).toContain('"{""email"":""audit.csv@test.local""}"')
      expect(await lastAudit('audit.exported')).toMatchObject({ actorUserId: adminId, details: { rows: 1, filters: { actor: m.id } } })
    })

    it('shows a non-admin only their own entries and those about files they own or that are shared with them', async () => {
      const owner = await member('audit.owner')
      const guest = await member('audit.guest')
      const stranger = await member('audit.stranger')
      const [file] = await db.insert(designFiles).values({ ownerId: owner.id, name: 'Landing' }).returning({ id: designFiles.id })
      const [hidden] = await db.insert(designFiles).values({ ownerId: stranger.id, name: 'Rahasia' }).returning({ id: designFiles.id })
      const content = Buffer.from('zip')
      const [version] = await db
        .insert(designFileVersions)
        .values({ fileId: file.id, versionNo: 1, content, sizeBytes: content.length, sha256: 'a'.repeat(64), createdBy: owner.id })
        .returning({ id: designFileVersions.id })
      await db.insert(fileShares).values({ fileId: file.id, userId: guest.id, role: 'viewer', createdBy: owner.id })
      await db.insert(auditLogs).values([
        { actorUserId: owner.id, action: 'file.saved', entityType: 'design_file', entityId: file.id },
        { actorUserId: owner.id, action: 'file.saved', entityType: 'design_file_version', entityId: version.id },
        { actorUserId: stranger.id, action: 'file.saved', entityType: 'design_file', entityId: hidden.id },
      ])
      const token = tokenOf((await login(guest.email, guest.password, { ip: '192.0.2.52' })).response)
      const seen = await audit('?limit=200', token)
      expect(seen.status).toBe(200)
      const rows = seen.body.data as { actorId: string | null; entityId: string | null }[]
      expect(rows.some(r => r.entityId === file.id)).toBe(true)
      expect(rows.some(r => r.entityId === version.id)).toBe(true)
      expect(rows.some(r => r.entityId === hidden.id)).toBe(false)
      expect(rows.every(r => r.actorId === guest.id || r.entityId === file.id || r.entityId === version.id)).toBe(true)
      // Filtering by another person does not widen what a non-admin sees.
      expect((await audit(`?actor=${stranger.id}`, token)).body.data).toHaveLength(0)
      const csv = await (await routes.audit()).GET(request('GET', '/audit?format=csv', { cookie: token }))
      expect(await csv.text()).not.toContain(hidden.id)
    })

    it('never stores a password anywhere in the log', async () => {
      const text = await allAuditText()
      expect(text).not.toContain(adminPassword)
      expect(text).not.toMatch(/"(new|current|password)"\s*:/)
    })
  })
})
