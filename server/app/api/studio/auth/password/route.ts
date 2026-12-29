import type { NextRequest } from 'next/server'
import { getDb } from '../../../../../db/client'
import { changePassword, passwordBody } from '../../../../../domain/auth/users'
import { auditCtx, fail, finish, internal, invalid, json, notJson, readJson, studioSession } from '../../../../../http/studio'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

/**
 * POST /api/studio/auth/password { current, new }
 * Changes the person's password (at least 12 characters), clears the temporary-password flag and
 * ends their other sessions. 422 when the current password is wrong or the new one is the same;
 * 429 (Retry-After in seconds) after 5 wrong current passwords in 15 minutes.
 */
export async function POST(request: NextRequest) {
  try {
    const guard = await studioSession(request, { allowPendingPassword: true })
    if ('response' in guard) return guard.response
    const raw = await readJson(request)
    if (!raw.ok) return notJson()
    const input = passwordBody.safeParse(raw.value)
    if (!input.success) return invalid(input.error)
    const result = await changePassword(getDb(), input.data, auditCtx(guard.ctx))
    if (result.kind === 'rate_limited') {
      const minutes = Math.ceil(result.retryAfterSeconds / 60)
      return fail(429, 'too_many_attempts', `Terlalu banyak percobaan dengan password saat ini yang salah. Coba lagi dalam ${minutes} menit.`, { retryAfterSeconds: result.retryAfterSeconds }, { 'Retry-After': String(result.retryAfterSeconds) })
    }
    if (result.kind === 'wrong_current') return fail(422, 'invalid_fields', 'Password tidak dapat diganti.', { fields: { current: 'Password saat ini salah.' } })
    if (result.kind === 'same') return fail(422, 'invalid_fields', 'Password tidak dapat diganti.', { fields: { new: 'Password baru harus berbeda dari password saat ini.' } })
    return finish(guard.ctx, json({ data: { changed: true, revokedSessions: result.revokedSessions } }))
  } catch (error) {
    return internal('POST /api/studio/auth/password', error)
  }
}
