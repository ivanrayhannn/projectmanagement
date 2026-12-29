import type { NextRequest } from 'next/server'
import { finish, internal, json, publicUser, studioSession } from '../../../../../http/studio'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

/**
 * GET /api/studio/auth/me: the signed-in person and their role; 401 without a live session.
 * ?optional=1: 200 { data: null } instead of 401, for the Studio page asking "am I signed in?"
 * on load (a 401 would show as an error in the browser console).
 */
export async function GET(request: NextRequest) {
  try {
    const guard = await studioSession(request, { allowPendingPassword: true })
    if ('response' in guard) {
      if (guard.response.status === 401 && request.nextUrl.searchParams.get('optional') === '1') return json({ data: null })
      return guard.response
    }
    const { session } = guard.ctx
    return finish(guard.ctx, json({ data: { user: publicUser(session.user), session: { id: session.id, expiresAt: session.expiresAt } } }))
  } catch (error) {
    return internal('GET /api/studio/auth/me', error)
  }
}
