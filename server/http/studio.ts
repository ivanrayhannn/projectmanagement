import { NextResponse, type NextRequest } from 'next/server'
import type { z } from 'zod'
import { getDb } from '../db/client'
import { AuditAction } from '../domain/audit/actions'
import { recordAudit } from '../domain/audit/record'
import { resolveSession, SESSION_TTL_MS, type ActiveSession } from '../domain/auth/sessions'

// HTTP helpers for /api/studio (FigCraft and Figpulu): the session cookie, the CSRF check, the
// session guard and JSON answers with messages in Indonesian for the person using the web.
//
// The guard (studioSession) is what any endpoint uses to know who is calling. Older endpoints that
// take ?viewedBy or a body field can switch to it later by reading ctx.session.user.id instead.

export const SESSION_COOKIE = 'figcraft_session'

const NO_STORE = { 'Cache-Control': 'no-store' }

/** JSON answer, never cached. */
export const json = (body: unknown, status = 200, headers: Record<string, string> = {}) => NextResponse.json(body, { status, headers: { ...NO_STORE, ...headers } })

/** Error answer: { error: { code, message, ...extra } }. */
export const fail = (status: number, code: string, message: string, extra: Record<string, unknown> = {}, headers: Record<string, string> = {}) =>
  json({ error: { code, message, ...extra } }, status, headers)

export const invalid = (error: z.ZodError) =>
  fail(400, 'invalid_request', 'Data yang dikirim tidak valid.', {
    issues: error.issues.map(issue => ({ path: issue.path.join('.'), message: issue.message })),
  })

/** The request body as JSON, or null when it is not JSON. */
export async function readJson(request: Request): Promise<{ ok: true; value: unknown } | { ok: false }> {
  try {
    return { ok: true, value: await request.json() }
  } catch {
    return { ok: false }
  }
}
export const notJson = () => fail(400, 'invalid_body', 'Kirim body permintaan sebagai JSON.')

export function internal(route: string, cause: unknown) {
  console.error(`${route} failed`, cause instanceof Error ? cause.message : cause)
  return fail(500, 'internal', 'Terjadi kesalahan di server. Coba lagi.')
}

// ---------------------------------------------------------------------------------------------
// Cookie

/**
 * Secure is set whenever the request came over HTTPS (directly or via a proxy that says so in
 * x-forwarded-proto) or the server runs in production; plain-http local development leaves it off,
 * since browsers drop Secure cookies on http://localhost only in some versions.
 */
function secureCookie(request: NextRequest) {
  return request.nextUrl.protocol === 'https:' || request.headers.get('x-forwarded-proto')?.split(',')[0].trim() === 'https' || process.env.NODE_ENV === 'production'
}

export function setSessionCookie(response: NextResponse, request: NextRequest, token: string, expiresAt: Date) {
  response.cookies.set({
    name: SESSION_COOKIE,
    value: token,
    httpOnly: true,
    secure: secureCookie(request),
    sameSite: 'lax',
    path: '/',
    expires: expiresAt,
    maxAge: Math.floor(SESSION_TTL_MS / 1000),
  })
  return response
}

export function clearSessionCookie(response: NextResponse, request: NextRequest) {
  response.cookies.set({ name: SESSION_COOKIE, value: '', httpOnly: true, secure: secureCookie(request), sameSite: 'lax', path: '/', maxAge: 0 })
  return response
}

// ---------------------------------------------------------------------------------------------
// CSRF
//
// The cookie is SameSite=Lax, which already keeps it off cross-site POSTs from other sites. As a
// second line, every non-GET request must prove it comes from our own pages:
//   - an Origin header whose host is the request's host (x-forwarded-host when a proxy sets it), or
//   - no Origin at all but an X-Requested-With header. A page on another site cannot add that
//     header without a CORS preflight, which this API never allows.
// An Origin from another host is refused even with X-Requested-With.

function requestHost(request: NextRequest) {
  return (request.headers.get('x-forwarded-host')?.split(',')[0].trim() || request.headers.get('host') || request.nextUrl.host).toLowerCase()
}

/** Null when the request passes, else why it does not. */
export function csrfRefusal(request: NextRequest): string | null {
  if (request.method === 'GET' || request.method === 'HEAD' || request.method === 'OPTIONS') return null
  const origin = request.headers.get('origin')
  if (origin && origin !== 'null') {
    try {
      return new URL(origin).host.toLowerCase() === requestHost(request) ? null : 'origin_mismatch'
    } catch {
      return 'origin_invalid'
    }
  }
  return request.headers.get('x-requested-with') ? null : 'origin_missing'
}

export const csrfFailed = () => fail(403, 'csrf', 'Permintaan ditolak karena tidak berasal dari halaman aplikasi ini. Muat ulang halaman lalu coba lagi.')

// ---------------------------------------------------------------------------------------------
// Session guard

export type StudioContext = { session: ActiveSession; request: NextRequest }

type GuardOptions = {
  /** Only admins (global_role admin). */
  admin?: boolean
  /** Allowed while the person still has to replace a temporary password (me, password, sign-out). */
  allowPendingPassword?: boolean
}

/** Records a refused request (403) as access.denied, with the route and the reason. */
export async function recordDenied(request: NextRequest, actor: string | null, session: string | null, reason: string, extra: Record<string, unknown> = {}) {
  await recordAudit({ actor, session, action: AuditAction.AccessDenied, result: 'denied', req: request, details: { method: request.method, path: request.nextUrl.pathname, reason, ...extra } })
}

/**
 * The caller's session, or the answer to send instead: 403 for a failed CSRF check, 401 without a
 * live session, 403 when the person must first change a temporary password or is not an admin.
 * Every 403 is written to the audit log; a 401 is not (no one to name, and it would let anyone
 * fill the log).
 */
export async function studioSession(request: NextRequest, options: GuardOptions = {}): Promise<{ response: NextResponse } | { ctx: StudioContext }> {
  const db = getDb()
  const session = await resolveSession(db, request.cookies.get(SESSION_COOKIE)?.value)
  const csrf = csrfRefusal(request)
  if (csrf) {
    await recordDenied(request, session?.user.id ?? null, session?.id ?? null, `csrf_${csrf}`)
    return { response: csrfFailed() }
  }
  if (!session) return { response: fail(401, 'unauthenticated', 'Sesi Anda sudah berakhir atau belum login. Silakan login.') }
  if (session.user.mustChangePassword && !options.allowPendingPassword) {
    await recordDenied(request, session.user.id, session.id, 'password_change_required')
    return { response: fail(403, 'password_change_required', 'Ganti password sementara Anda terlebih dahulu.') }
  }
  if (options.admin && session.user.globalRole !== 'admin') {
    await recordDenied(request, session.user.id, session.id, 'admin_only')
    return { response: fail(403, 'forbidden', 'Hanya admin yang dapat melakukan ini.') }
  }
  return { ctx: { session, request } }
}

/** Sends the cookie again when the guard moved the session's expiry forward (7 days rolling). */
export function finish(ctx: StudioContext, response: NextResponse) {
  if (ctx.session.renewed) {
    const token = ctx.request.cookies.get(SESSION_COOKIE)?.value
    if (token) setSessionCookie(response, ctx.request, token, ctx.session.expiresAt)
  }
  return response
}

/** Audit fields for an action done in this session. */
export const auditCtx = (ctx: StudioContext) => ({ actor: ctx.session.user.id, session: ctx.session.id, req: ctx.request })

/** The person as the API shows them. */
export const publicUser = (u: ActiveSession['user']) => ({ id: u.id, name: u.name, email: u.email, role: u.globalRole, mustChangePassword: u.mustChangePassword })
