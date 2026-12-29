import type { NextRequest } from 'next/server'
import { getDb } from '../../../../db/client'
import { createUser, createUserBody, listUsers } from '../../../../domain/auth/users'
import { auditCtx, fail, finish, internal, invalid, json, notJson, readJson, studioSession } from '../../../../http/studio'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

/** GET /api/studio/users: every person, by name (admins only). */
export async function GET(request: NextRequest) {
  try {
    const guard = await studioSession(request, { admin: true })
    if ('response' in guard) return guard.response
    return finish(guard.ctx, json({ data: await listUsers(getDb()) }))
  } catch (error) {
    return internal('GET /api/studio/users', error)
  }
}

/**
 * POST /api/studio/users { name, email, role } (admins only)
 * 201 { data: { user, temporaryPassword } }. The temporary password is shown this once and never
 * stored in clear; the person must replace it at first sign-in. 409 when the email is taken.
 */
export async function POST(request: NextRequest) {
  try {
    const guard = await studioSession(request, { admin: true })
    if ('response' in guard) return guard.response
    const raw = await readJson(request)
    if (!raw.ok) return notJson()
    const input = createUserBody.safeParse(raw.value)
    if (!input.success) return invalid(input.error)
    const result = await createUser(getDb(), input.data, auditCtx(guard.ctx))
    if (result.kind === 'email_taken') return fail(409, 'email_taken', 'Email sudah terdaftar.')
    return finish(guard.ctx, json({ data: { user: result.user, temporaryPassword: result.temporaryPassword } }, 201))
  } catch (error) {
    return internal('POST /api/studio/users', error)
  }
}
