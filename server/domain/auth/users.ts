import { randomInt } from 'node:crypto'
import { and, asc, eq, gt, sql } from 'drizzle-orm'
import { z } from 'zod'
import type { Db } from '../../db/client'
import { auditLogs, users } from '../../db/schema'
import { globalRole } from '../../db/schema/enums'
import { AuditAction } from '../audit/actions'
import { recordAudit } from '../audit/record'
import { hashPassword, MIN_PASSWORD_LENGTH, verifyPassword } from './password'
import { revokeAllSessions } from './sessions'

// People management for admins (create, edit, deactivate, reset password) and a person changing
// their own password. Every change is written to audit_logs; passwords never are.

type AuditCtx = { actor: string; session: string; req: { headers: Headers } }

// No 0/O, 1/l/I: a temporary password is read off a screen and typed by hand.
const TEMP_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789'

/** A random 16-character temporary password (about 93 bits). */
export function temporaryPassword(length = 16) {
  let out = ''
  for (let i = 0; i < length; i++) out += TEMP_ALPHABET[randomInt(TEMP_ALPHABET.length)]
  return out
}

export const roleSchema = z.enum(globalRole.enumValues, { message: `Peran harus salah satu dari: ${globalRole.enumValues.join(', ')}.` })
const nameSchema = z.string({ message: 'Nama wajib diisi.' }).trim().min(1, 'Nama wajib diisi.').max(120, 'Nama paling panjang 120 karakter.')

export const createUserBody = z.strictObject({
  name: nameSchema,
  email: z
    .string({ message: 'Email wajib diisi.' })
    .trim()
    .toLowerCase()
    .max(254, 'Email terlalu panjang.')
    .pipe(z.email({ message: 'Format email tidak valid.' })),
  role: roleSchema,
})

export const updateUserBody = z
  .strictObject({ name: nameSchema.optional(), role: roleSchema.optional(), isActive: z.boolean({ message: 'isActive harus true atau false.' }).optional() })
  .refine(b => b.name !== undefined || b.role !== undefined || b.isActive !== undefined, { message: 'Kirim minimal satu dari name, role, isActive.' })

export const passwordBody = z.strictObject({
  current: z.string({ message: 'Password saat ini wajib diisi.' }).min(1, 'Password saat ini wajib diisi.').max(1024),
  new: z.string({ message: 'Password baru wajib diisi.' }).min(MIN_PASSWORD_LENGTH, `Password baru minimal ${MIN_PASSWORD_LENGTH} karakter.`).max(1024, 'Password baru terlalu panjang.'),
})

export const userColumns = {
  id: users.id,
  name: users.name,
  email: users.email,
  role: users.globalRole,
  isActive: users.isActive,
  mustChangePassword: users.mustChangePassword,
  lastLoginAt: users.lastLoginAt,
  passwordChangedAt: users.passwordChangedAt,
  createdAt: users.createdAt,
}

/** Every person by name, with how many design files they own (not in the bin), for Kelola user. */
export const listUsers = (db: Db) =>
  db
    .select({ ...userColumns, fileCount: sql<number>`(select count(*)::int from design_files df where df.owner_id = "users"."id" and df.deleted_at is null)` })
    .from(users)
    .orderBy(asc(users.name))

export async function createUser(db: Db, input: z.infer<typeof createUserBody>, ctx: AuditCtx) {
  const password = temporaryPassword()
  const passwordHash = await hashPassword(password)
  return db.transaction(async tx => {
    const [taken] = await tx.select({ id: users.id }).from(users).where(eq(users.email, input.email))
    if (taken) return { kind: 'email_taken' as const }
    const [user] = await tx
      .insert(users)
      .values({ name: input.name, email: input.email, globalRole: input.role, passwordHash, mustChangePassword: true })
      .onConflictDoNothing({ target: users.email })
      .returning(userColumns)
    if (!user) return { kind: 'email_taken' as const }
    await recordAudit({ db: tx, ...ctx, action: AuditAction.UserCreated, entity: { type: 'user', id: user.id }, details: { email: user.email, role: user.role } })
    return { kind: 'ok' as const, user, temporaryPassword: password }
  })
}

export type UserRow = Omit<Awaited<ReturnType<typeof listUsers>>[number], 'fileCount'>

export type UpdateResult =
  | { kind: 'ok'; user: UserRow; revokedSessions: number }
  | { kind: 'not_found' }
  | { kind: 'refused'; code: 'self_deactivation' | 'last_admin'; message: string }

/** Admin edit: name, role, active. Never leaves the system without an active admin. */
export async function updateUser(db: Db, id: string, input: z.infer<typeof updateUserBody>, ctx: AuditCtx): Promise<UpdateResult> {
  return db.transaction(async tx => {
    // Locks the active admins, so two admins demoting each other at once cannot both succeed.
    const admins = await tx.select({ id: users.id }).from(users).where(and(eq(users.globalRole, 'admin'), eq(users.isActive, true))).for('update')
    const [before] = await tx.select(userColumns).from(users).where(eq(users.id, id)).for('update')
    if (!before) return { kind: 'not_found' as const }

    if (input.isActive === false && id === ctx.actor) {
      return { kind: 'refused' as const, code: 'self_deactivation' as const, message: 'Anda tidak dapat menonaktifkan akun Anda sendiri.' }
    }
    const losesAdmin = before.role === 'admin' && before.isActive && (input.isActive === false || (input.role !== undefined && input.role !== 'admin'))
    if (losesAdmin && admins.length <= 1) {
      return { kind: 'refused' as const, code: 'last_admin' as const, message: 'Harus selalu ada minimal satu admin aktif. Jadikan user lain admin terlebih dahulu.' }
    }

    const changes: Record<string, { from: unknown; to: unknown }> = {}
    if (input.name !== undefined && input.name !== before.name) changes.name = { from: before.name, to: input.name }
    if (input.role !== undefined && input.role !== before.role) changes.role = { from: before.role, to: input.role }
    if (input.isActive !== undefined && input.isActive !== before.isActive) changes.isActive = { from: before.isActive, to: input.isActive }
    if (!Object.keys(changes).length) return { kind: 'ok' as const, user: before, revokedSessions: 0 }

    const [user] = await tx
      .update(users)
      .set({ name: input.name ?? before.name, globalRole: input.role ?? before.role, isActive: input.isActive ?? before.isActive })
      .where(eq(users.id, id))
      .returning(userColumns)
    const entity = { type: 'user' as const, id }
    let revokedSessions = 0
    const { isActive, ...others } = changes
    if (Object.keys(others).length || (isActive && isActive.to === true)) {
      await recordAudit({ db: tx, ...ctx, action: AuditAction.UserUpdated, entity, details: { email: before.email, changes } })
    }
    if (isActive && isActive.to === false) {
      revokedSessions = await revokeAllSessions(tx, id)
      await recordAudit({ db: tx, ...ctx, action: AuditAction.UserDeactivated, entity, details: { email: before.email, revokedSessions } })
    }
    return { kind: 'ok' as const, user, revokedSessions }
  })
}

/** Admin reset: a new temporary password, all sessions ended, change required at next sign-in. */
export async function resetPassword(db: Db, id: string, ctx: AuditCtx) {
  const password = temporaryPassword()
  const passwordHash = await hashPassword(password)
  return db.transaction(async tx => {
    const [user] = await tx.update(users).set({ passwordHash, mustChangePassword: true }).where(eq(users.id, id)).returning(userColumns)
    if (!user) return { kind: 'not_found' as const }
    const revokedSessions = await revokeAllSessions(tx, id)
    await recordAudit({ db: tx, ...ctx, action: AuditAction.UserPasswordReset, entity: { type: 'user', id }, details: { email: user.email, revokedSessions } })
    return { kind: 'ok' as const, user, temporaryPassword: password, revokedSessions }
  })
}

export const PASSWORD_CHANGE_MAX_FAILURES = 5
export const PASSWORD_CHANGE_WINDOW_MS = 15 * 60 * 1000

/**
 * Wrong current passwords given by this person in the last 15 minutes (since their last successful
 * change), read back from audit_logs like the sign-in limit; null while under 5.
 */
export async function passwordChangeLockout(db: Db, userId: string, now = new Date()): Promise<{ retryAfterSeconds: number } | null> {
  const since = new Date(now.getTime() - PASSWORD_CHANGE_WINDOW_MS)
  const mine = and(eq(auditLogs.actorUserId, userId), gt(auditLogs.occurredAt, since))
  const [last] = await db
    .select({ at: sql<Date | null>`max(${auditLogs.occurredAt})` })
    .from(auditLogs)
    .where(and(eq(auditLogs.action, AuditAction.AuthPasswordChanged), eq(auditLogs.result, 'success'), mine))
  const after = last?.at ? new Date(last.at) : since
  const failures = await db
    .select({ at: auditLogs.occurredAt })
    .from(auditLogs)
    .where(and(eq(auditLogs.action, AuditAction.AuthPasswordChangeFailed), eq(auditLogs.result, 'failure'), mine, gt(auditLogs.occurredAt, after)))
    .orderBy(auditLogs.occurredAt)
  if (failures.length < PASSWORD_CHANGE_MAX_FAILURES) return null
  const oldest = failures[failures.length - PASSWORD_CHANGE_MAX_FAILURES].at
  return { retryAfterSeconds: Math.max(1, Math.ceil((oldest.getTime() + PASSWORD_CHANGE_WINDOW_MS - now.getTime()) / 1000)) }
}

/**
 * A person changes their own password; their other sessions end. After 5 wrong current passwords
 * in 15 minutes the change is refused without checking the password (rate_limited), so a stolen
 * session cannot be used to guess it.
 */
export async function changePassword(db: Db, input: z.infer<typeof passwordBody>, ctx: AuditCtx) {
  const entity = { type: 'user' as const, id: ctx.actor }
  const locked = await passwordChangeLockout(db, ctx.actor)
  if (locked) {
    // Result denied, so attempts made while locked do not keep the lock going.
    await recordAudit({ db, ...ctx, action: AuditAction.AuthPasswordChangeFailed, entity, result: 'denied', details: { reason: 'rate_limited' } })
    return { kind: 'rate_limited' as const, ...locked }
  }
  const [person] = await db.select({ passwordHash: users.passwordHash }).from(users).where(eq(users.id, ctx.actor))
  if (!person?.passwordHash || !(await verifyPassword(person.passwordHash, input.current))) {
    await recordAudit({ db, ...ctx, action: AuditAction.AuthPasswordChangeFailed, entity, result: 'failure', details: { reason: 'wrong_current' } })
    return { kind: 'wrong_current' as const }
  }
  if (input.new === input.current) return { kind: 'same' as const }
  const passwordHash = await hashPassword(input.new)
  return db.transaction(async tx => {
    await tx.update(users).set({ passwordHash, mustChangePassword: false, passwordChangedAt: sql`now()` }).where(eq(users.id, ctx.actor))
    const revokedSessions = await revokeAllSessions(tx, ctx.actor, { except: ctx.session })
    await recordAudit({ db: tx, ...ctx, action: AuditAction.AuthPasswordChanged, entity, details: { revokedSessions } })
    return { kind: 'ok' as const, revokedSessions }
  })
}
