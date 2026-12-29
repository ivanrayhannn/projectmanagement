import type { NextRequest } from 'next/server'
import { z } from 'zod'
import { getDb } from '../../../../../db/client'
import { AuditAction } from '../../../../../domain/audit/actions'
import { clientIp, recordAudit, userAgentOf } from '../../../../../domain/audit/record'
import { login } from '../../../../../domain/auth/login'
import { csrfFailed, csrfRefusal, fail, internal, invalid, json, notJson, publicUser, readJson, setSessionCookie } from '../../../../../http/studio'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

const body = z.object({
  email: z.string({ message: 'Email wajib diisi.' }).trim().min(1, 'Email wajib diisi.').max(254, 'Email terlalu panjang.'),
  password: z.string({ message: 'Password wajib diisi.' }).min(1, 'Password wajib diisi.').max(1024, 'Password terlalu panjang.'),
})

/**
 * POST /api/studio/auth/login { email, password }
 * 200 { data: { user } } with the session cookie. 401 for a wrong email or password (one message
 * for both), 403 account_inactive, 429 after 5 failures for the email and IP in 15 minutes
 * (Retry-After in seconds).
 */
export async function POST(request: NextRequest) {
  try {
    const csrf = csrfRefusal(request)
    if (csrf) {
      await recordAudit({ actor: null, action: AuditAction.AccessDenied, result: 'denied', req: request, details: { method: 'POST', path: request.nextUrl.pathname, reason: `csrf_${csrf}` } })
      return csrfFailed()
    }
    const raw = await readJson(request)
    if (!raw.ok) return notJson()
    const input = body.safeParse(raw.value)
    if (!input.success) return invalid(input.error)

    const result = await login(getDb(), input.data, { ip: clientIp(request), userAgent: userAgentOf(request), req: request })
    if (result.kind === 'rate_limited') {
      const minutes = Math.ceil(result.retryAfterSeconds / 60)
      return fail(429, 'too_many_attempts', `Terlalu banyak percobaan login yang gagal. Coba lagi dalam ${minutes} menit.`, { retryAfterSeconds: result.retryAfterSeconds }, { 'Retry-After': String(result.retryAfterSeconds) })
    }
    if (result.kind === 'invalid') return fail(401, 'invalid_credentials', 'Email atau password salah.')
    if (result.kind === 'inactive') return fail(403, 'account_inactive', 'Akun Anda dinonaktifkan. Hubungi admin.')
    return setSessionCookie(json({ data: { user: publicUser(result.user) } }), request, result.session.token, result.session.expiresAt)
  } catch (error) {
    return internal('POST /api/studio/auth/login', error)
  }
}
