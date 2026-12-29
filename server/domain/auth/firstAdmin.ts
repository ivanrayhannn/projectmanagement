import { eq } from 'drizzle-orm'
import type { Db } from '../../db/client'
import { auditLogs, users } from '../../db/schema'
import { AuditAction } from '../audit/actions'
import { hashPassword, MIN_PASSWORD_LENGTH } from './password'

export type FirstAdminInput = { email?: string; password?: string; name?: string }

/** Reads and checks the first admin's details; throws a message that says what to set. */
export function firstAdminFromEnv(env: Record<string, string | undefined> = process.env): Required<FirstAdminInput> {
  const email = env.ADMIN_EMAIL?.trim().toLowerCase() ?? ''
  const password = env.ADMIN_PASSWORD ?? ''
  const missing = [!email && 'ADMIN_EMAIL', !password && 'ADMIN_PASSWORD'].filter(Boolean)
  if (missing.length) throw new Error(`${missing.join(' and ')} ${missing.length > 1 ? 'are' : 'is'} not set. Set them in .env (there is no default password).`)
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error(`ADMIN_EMAIL "${email}" is not an email address.`)
  if (password.length < MIN_PASSWORD_LENGTH) throw new Error(`ADMIN_PASSWORD must be at least ${MIN_PASSWORD_LENGTH} characters.`)
  return { email, password, name: env.ADMIN_NAME?.trim() || 'Administrator' }
}

/**
 * Creates the first admin, who then creates everyone else. An existing account with the same
 * email is left as it is (its password is never overwritten): the call reports it instead.
 */
export async function createFirstAdmin(db: Db, input: Required<FirstAdminInput>) {
  return db.transaction(async tx => {
    const [existing] = await tx.select({ id: users.id, globalRole: users.globalRole }).from(users).where(eq(users.email, input.email))
    if (existing) return { created: false as const, id: existing.id, globalRole: existing.globalRole }
    const now = new Date()
    const [admin] = await tx
      .insert(users)
      .values({ name: input.name, email: input.email, passwordHash: await hashPassword(input.password), globalRole: 'admin', passwordChangedAt: now })
      .returning({ id: users.id })
    await tx.insert(auditLogs).values({
      action: AuditAction.UserCreated,
      entityType: 'user',
      entityId: admin.id,
      details: { via: 'seed', email: input.email, globalRole: 'admin' },
    })
    return { created: true as const, id: admin.id, globalRole: 'admin' as const }
  })
}
