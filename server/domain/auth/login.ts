import { and, eq, gt, sql } from 'drizzle-orm'
import type { Db } from '../../db/client'
import { auditLogs, users } from '../../db/schema'
import { AuditAction } from '../audit/actions'
import { recordAudit } from '../audit/record'
import { hashPassword, verifyPassword } from './password'
import { createSession, type SessionUser } from './sessions'

// Sign-in with email and password. Every attempt is written to audit_logs, and the rate limit is
// read back from there: at most 5 failed attempts per email and IP in 15 minutes (counted since the
// last successful sign-in from that email and IP). Using the log keeps the limit across restarts
// and across several server processes, with no extra table.

export const LOGIN_MAX_FAILURES = 5
export const LOGIN_WINDOW_MS = 15 * 60 * 1000

type Meta = { ip: string | null; userAgent: string | null; req: { headers: Headers } }

export type LoginResult =
  | { kind: 'ok'; user: SessionUser; session: { id: string; token: string; expiresAt: Date } }
  | { kind: 'invalid' }
  | { kind: 'inactive' }
  | { kind: 'rate_limited'; retryAfterSeconds: number }

// Verified against when the email is unknown, so the answer takes as long as for a wrong password.
let dummyHash: Promise<string> | null = null
const timingDecoy = () => (dummyHash ??= hashPassword('decoy-password-not-used-for-anything'))

/** Failed attempts for the email and IP inside the window, after the last success; null when under the limit. */
export async function loginLockout(db: Db, email: string, ip: string | null, now = new Date()): Promise<{ retryAfterSeconds: number } | null> {
  const since = new Date(now.getTime() - LOGIN_WINDOW_MS)
  const sameSource = and(sql`${auditLogs.details} ->> 'email' = ${email}`, sql`${auditLogs.ip} is not distinct from ${ip}::inet`, gt(auditLogs.occurredAt, since))
  const [last] = await db
    .select({ at: sql<Date | null>`max(${auditLogs.occurredAt})` })
    .from(auditLogs)
    .where(and(eq(auditLogs.action, AuditAction.AuthLogin), sameSource))
  const after = last?.at ? new Date(last.at) : since
  const failures = await db
    .select({ at: auditLogs.occurredAt })
    .from(auditLogs)
    .where(and(eq(auditLogs.action, AuditAction.AuthLoginFailed), sameSource, gt(auditLogs.occurredAt, after)))
    .orderBy(auditLogs.occurredAt)
  if (failures.length < LOGIN_MAX_FAILURES) return null
  // Unlocks when the oldest counted failure that keeps the count at the limit leaves the window.
  const oldest = failures[failures.length - LOGIN_MAX_FAILURES].at
  return { retryAfterSeconds: Math.max(1, Math.ceil((oldest.getTime() + LOGIN_WINDOW_MS - now.getTime()) / 1000)) }
}

export async function login(db: Db, input: { email: string; password: string }, meta: Meta): Promise<LoginResult> {
  const email = input.email.trim().toLowerCase()
  const audit = { db, req: meta.req }

  const locked = await loginLockout(db, email, meta.ip)
  if (locked) {
    // Its own action, so attempts made while locked do not keep the lock going.
    await recordAudit({ ...audit, actor: null, action: AuditAction.AuthLoginRateLimited, result: 'denied', details: { email } })
    return { kind: 'rate_limited', ...locked }
  }

  const [person] = await db
    .select({ id: users.id, name: users.name, email: users.email, globalRole: users.globalRole, passwordHash: users.passwordHash, isActive: users.isActive, mustChangePassword: users.mustChangePassword })
    .from(users)
    .where(eq(users.email, email))

  const matches = person?.passwordHash ? await verifyPassword(person.passwordHash, input.password) : (await verifyPassword(await timingDecoy(), input.password), false)
  if (!person || !matches) {
    const reason = !person ? 'unknown_email' : person.passwordHash ? 'wrong_password' : 'no_password_set'
    await recordAudit({ ...audit, actor: person?.id ?? null, action: AuditAction.AuthLoginFailed, result: 'failure', entity: person ? { type: 'user', id: person.id } : null, details: { email, reason } })
    return { kind: 'invalid' }
  }
  // Said only after the right password, so it does not reveal which emails exist.
  if (!person.isActive) {
    await recordAudit({ ...audit, actor: person.id, action: AuditAction.AuthLoginFailed, result: 'failure', entity: { type: 'user', id: person.id }, details: { email, reason: 'inactive' } })
    return { kind: 'inactive' }
  }

  const now = new Date()
  const session = await createSession(db, person.id, { ip: meta.ip, userAgent: meta.userAgent }, now)
  await db.update(users).set({ lastLoginAt: now }).where(eq(users.id, person.id))
  await recordAudit({ ...audit, actor: person.id, session: session.id, action: AuditAction.AuthLogin, entity: { type: 'session', id: session.id }, details: { email } })
  const user: SessionUser = { id: person.id, name: person.name, email: person.email, globalRole: person.globalRole, mustChangePassword: person.mustChangePassword }
  return { kind: 'ok', user, session }
}
