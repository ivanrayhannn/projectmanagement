import type { NextRequest } from 'next/server'
import { z } from 'zod'
import { getDb } from '../../../../../../db/client'
import { resetPassword } from '../../../../../../domain/auth/users'
import { auditCtx, clearSessionCookie, fail, finish, internal, json, studioSession } from '../../../../../../http/studio'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

/**
 * POST /api/studio/users/{id}/reset-password (admins only)
 * A new temporary password, returned this once; all the person's sessions end and they must choose
 * a new password at the next sign-in.
 */
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const guard = await studioSession(request, { admin: true })
    if ('response' in guard) return guard.response
    const id = z.uuid().safeParse((await params).id)
    if (!id.success) return fail(404, 'not_found', 'User tidak ditemukan.')
    const result = await resetPassword(getDb(), id.data, auditCtx(guard.ctx))
    if (result.kind === 'not_found') return fail(404, 'not_found', 'User tidak ditemukan.')
    const response = json({ data: { user: result.user, temporaryPassword: result.temporaryPassword, revokedSessions: result.revokedSessions } })
    // An admin resetting their own password has just ended this session too.
    return id.data === guard.ctx.session.user.id ? clearSessionCookie(response, request) : finish(guard.ctx, response)
  } catch (error) {
    return internal('POST /api/studio/users/{id}/reset-password', error)
  }
}
