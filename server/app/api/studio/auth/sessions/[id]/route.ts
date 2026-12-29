import type { NextRequest } from 'next/server'
import { z } from 'zod'
import { getDb } from '../../../../../../db/client'
import { AuditAction } from '../../../../../../domain/audit/actions'
import { recordAudit } from '../../../../../../domain/audit/record'
import { revokeSession } from '../../../../../../domain/auth/sessions'
import { auditCtx, clearSessionCookie, fail, finish, internal, json, studioSession } from '../../../../../../http/studio'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

const NOT_FOUND = 'Sesi tidak ditemukan atau sudah berakhir.'

/**
 * DELETE /api/studio/auth/sessions/{id}: ends one of the person's own sessions. 404 for a session
 * that is not theirs or already ended. Ending the current one also clears the cookie.
 */
export async function DELETE(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const guard = await studioSession(request, { allowPendingPassword: true })
    if ('response' in guard) return guard.response
    const id = z.uuid().safeParse((await params).id)
    if (!id.success) return fail(404, 'not_found', NOT_FOUND)
    const { session } = guard.ctx
    if (!(await revokeSession(getDb(), session.user.id, id.data))) return fail(404, 'not_found', NOT_FOUND)
    const current = id.data === session.id
    await recordAudit({ ...auditCtx(guard.ctx), action: AuditAction.SessionRevoked, entity: { type: 'session', id: id.data }, details: { currentSession: current } })
    const response = json({ data: { revoked: true, current } })
    return current ? clearSessionCookie(response, request) : finish(guard.ctx, response)
  } catch (error) {
    return internal('DELETE /api/studio/auth/sessions/{id}', error)
  }
}
