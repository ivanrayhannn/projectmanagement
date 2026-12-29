import type { NextRequest } from 'next/server'
import { getDb } from '../../../../../db/client'
import { AuditAction } from '../../../../../domain/audit/actions'
import { recordAudit } from '../../../../../domain/audit/record'
import { revokeAllSessions } from '../../../../../domain/auth/sessions'
import { auditCtx, clearSessionCookie, internal, json, studioSession } from '../../../../../http/studio'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

/** POST /api/studio/auth/logout-all: ends every session of the person, this one included. */
export async function POST(request: NextRequest) {
  try {
    const guard = await studioSession(request, { allowPendingPassword: true })
    if ('response' in guard) return guard.response
    const revokedSessions = await revokeAllSessions(getDb(), guard.ctx.session.user.id)
    await recordAudit({ ...auditCtx(guard.ctx), action: AuditAction.AuthLogoutAll, entity: { type: 'user', id: guard.ctx.session.user.id }, details: { revokedSessions } })
    return clearSessionCookie(json({ data: { revokedSessions } }), request)
  } catch (error) {
    return internal('POST /api/studio/auth/logout-all', error)
  }
}
