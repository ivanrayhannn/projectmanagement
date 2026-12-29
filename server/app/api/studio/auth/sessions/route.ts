import type { NextRequest } from 'next/server'
import { getDb } from '../../../../../db/client'
import { listSessions } from '../../../../../domain/auth/sessions'
import { finish, internal, json, studioSession } from '../../../../../http/studio'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

/** GET /api/studio/auth/sessions: the person's live sessions (browser, IP, last active), current one marked. */
export async function GET(request: NextRequest) {
  try {
    const guard = await studioSession(request, { allowPendingPassword: true })
    if ('response' in guard) return guard.response
    const { session } = guard.ctx
    return finish(guard.ctx, json({ data: await listSessions(getDb(), session.user.id, session.id) }))
  } catch (error) {
    return internal('GET /api/studio/auth/sessions', error)
  }
}
