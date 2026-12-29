import { and, asc, eq } from 'drizzle-orm'
import { z } from 'zod'
import type { Db } from '../../db/client'
import { fileShares, users } from '../../db/schema'
import { fileShareRole } from '../../db/schema/enums'
import { AuditAction } from '../audit/actions'
import { recordAudit } from '../audit/record'
import type { AuditCtx } from './files'

// Sharing a design file with other people (owner only): by email, as editor or viewer.

const email = z
  .string({ message: 'Email wajib diisi.' })
  .trim()
  .toLowerCase()
  .max(254, 'Email terlalu panjang.')
  .pipe(z.email({ message: 'Format email tidak valid.' }))

export const shareBody = z.strictObject({
  email,
  role: z.enum(fileShareRole.enumValues, { message: 'Peran harus editor atau viewer.' }),
})

export const unshareQuery = z
  .strictObject({ email: email.optional(), userId: z.uuid({ message: 'userId harus id user (UUID).' }).optional() })
  .refine(q => Boolean(q.email) !== Boolean(q.userId), { message: 'Kirim salah satu: email atau userId.' })

export async function listShares(db: Db, fileId: string) {
  const rows = await db
    .select({ userId: users.id, name: users.name, email: users.email, isActive: users.isActive, role: fileShares.role, createdAt: fileShares.createdAt })
    .from(fileShares)
    .innerJoin(users, eq(users.id, fileShares.userId))
    .where(eq(fileShares.fileId, fileId))
    .orderBy(asc(users.name))
  return rows.map(r => ({ user: { id: r.userId, name: r.name, email: r.email, isActive: r.isActive }, role: r.role, createdAt: r.createdAt }))
}

export type ShareResult =
  | { kind: 'ok'; change: 'added' | 'updated' | 'unchanged'; share: { user: { id: string; name: string; email: string }; role: 'editor' | 'viewer' } }
  | { kind: 'no_user' }
  | { kind: 'self' }

/** Adds a share, or changes its role. The person must be an active user other than the owner. */
export async function putShare(db: Db, fileId: string, ownerId: string, input: z.infer<typeof shareBody>, ctx: AuditCtx): Promise<ShareResult> {
  return db.transaction(async tx => {
    const [person] = await tx.select({ id: users.id, name: users.name, email: users.email }).from(users).where(and(eq(users.email, input.email), eq(users.isActive, true)))
    if (!person) return { kind: 'no_user' as const }
    if (person.id === ownerId) return { kind: 'self' as const }
    const [before] = await tx.select({ role: fileShares.role }).from(fileShares).where(and(eq(fileShares.fileId, fileId), eq(fileShares.userId, person.id))).for('update')
    const share = { user: person, role: input.role }
    const entity = { type: 'design_file' as const, id: fileId }
    if (!before) {
      await tx.insert(fileShares).values({ fileId, userId: person.id, role: input.role, createdBy: ctx.actor })
      await recordAudit({ db: tx, ...ctx, action: AuditAction.FileShared, entity, details: { userId: person.id, email: person.email, role: input.role } })
      return { kind: 'ok' as const, change: 'added' as const, share }
    }
    if (before.role === input.role) return { kind: 'ok' as const, change: 'unchanged' as const, share }
    await tx.update(fileShares).set({ role: input.role }).where(and(eq(fileShares.fileId, fileId), eq(fileShares.userId, person.id)))
    await recordAudit({ db: tx, ...ctx, action: AuditAction.FileShareUpdated, entity, details: { userId: person.id, email: person.email, from: before.role, to: input.role } })
    return { kind: 'ok' as const, change: 'updated' as const, share }
  })
}

/** Ends a share; false when there was none. */
export async function removeShare(db: Db, fileId: string, who: { email?: string; userId?: string }, ctx: AuditCtx) {
  return db.transaction(async tx => {
    const [person] = await tx
      .select({ id: users.id, email: users.email })
      .from(users)
      .where(who.userId ? eq(users.id, who.userId) : eq(users.email, who.email!))
    if (!person) return false
    const removed = await tx.delete(fileShares).where(and(eq(fileShares.fileId, fileId), eq(fileShares.userId, person.id))).returning({ role: fileShares.role })
    if (!removed.length) return false
    await recordAudit({ db: tx, ...ctx, action: AuditAction.FileUnshared, entity: { type: 'design_file', id: fileId }, details: { userId: person.id, email: person.email, role: removed[0].role } })
    return true
  })
}
