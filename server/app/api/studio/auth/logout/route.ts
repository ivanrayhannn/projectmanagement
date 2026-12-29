import type { NextRequest } from 'next/server'
import { getDb } from '../../../../../db/client'
import { AuditAction } from '../../../../../domain/audit/actions'
import { recordAudit } from '../../../../../domain/audit/record'
import { revokeSession } from '../../../../../domain/auth/sessions'
import { auditCtx, clearSessionCookie, internal, json, studioSession } from '../../../../../http/studio'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

/** POST /api/studio/auth/logout: ends this session and clears the cookie. */
export async function POST(request: NextRequest) {
  try {
    const guard = await studioSession(request, { allowPendingPassword: true })
    if ('response' in guard) return guard.response
    const { session } = guard.ctx
    await revokeSession(getDb(), session.user.id, session.id)
    await recordAudit({ ...auditCtx(guard.ctx), action: AuditAction.AuthLogout, entity: { type: 'session', id: session.id } })
    return clearSessionCookie(json({ data: { loggedOut: true } }), request)
  } catch (error) {
    return internal('POST /api/studio/auth/logout', error)
  }
}
