import type { NextRequest } from 'next/server'
import { z } from 'zod'
import { getDb } from '../../../../../db/client'
import { updateUser, updateUserBody } from '../../../../../domain/auth/users'
import { auditCtx, fail, finish, internal, invalid, json, notJson, readJson, studioSession } from '../../../../../http/studio'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

const NOT_FOUND = 'User tidak ditemukan.'

/**
 * PATCH /api/studio/users/{id} { name?, role?, isActive? } (admins only)
 * Deactivating ends all the person's sessions. 409 self_deactivation / last_admin: an admin cannot
 * deactivate themselves, and the last active admin cannot be deactivated or demoted.
 */
export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const guard = await studioSession(request, { admin: true })
    if ('response' in guard) return guard.response
    const id = z.uuid().safeParse((await params).id)
    if (!id.success) return fail(404, 'not_found', NOT_FOUND)
    const raw = await readJson(request)
    if (!raw.ok) return notJson()
    const input = updateUserBody.safeParse(raw.value)
    if (!input.success) return invalid(input.error)
    const result = await updateUser(getDb(), id.data, input.data, auditCtx(guard.ctx))
    if (result.kind === 'not_found') return fail(404, 'not_found', NOT_FOUND)
    if (result.kind === 'refused') return fail(409, result.code, result.message)
    return finish(guard.ctx, json({ data: { user: result.user, revokedSessions: result.revokedSessions } }))
  } catch (error) {
    return internal('PATCH /api/studio/users/{id}', error)
  }
}
