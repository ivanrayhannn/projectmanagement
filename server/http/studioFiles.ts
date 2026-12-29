import type { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { getDb } from '../db/client'
import { AuditAction } from '../domain/audit/actions'
import { recordAudit } from '../domain/audit/record'
import { fileAccess, roleAllows, type FileNeed, type FileRole, type FileRow } from '../domain/designFiles/access'
import { fail, recordDenied, studioSession, type StudioContext } from './studio'

// Shared pieces of the /api/studio/files routes: the access check on one file and bounded body
// reading.

export type FileContext = { ctx: StudioContext; file: FileRow; role: FileRole }

const NOT_FOUND = 'File tidak ditemukan atau Anda tidak punya akses.'
export const fileNotFound = () => fail(404, 'not_found', NOT_FOUND)

type FileGuardOptions = {
  /** 'only': the file must be in the bin (restore). Default: a file in the bin is not found. */
  deleted?: 'only'
}

/**
 * The session, the file and the caller's role, or the answer to send instead. A file the caller
 * has no role on, or that does not exist, is 404 with the same message for both, so nobody learns
 * which files exist; a role too low for the action (a viewer saving, an editor renaming) is 403.
 * Both are written to the audit log as access.denied, with the same reason "no_access" for the
 * first case, since a person can read their own log entries.
 */
export async function fileGuard(request: NextRequest, rawId: string, need: FileNeed, options: FileGuardOptions = {}): Promise<{ response: NextResponse } | FileContext> {
  const guard = await studioSession(request)
  if ('response' in guard) return guard
  const { session } = guard.ctx
  const id = z.uuid().safeParse(rawId)
  if (!id.success) {
    await recordDenied(request, session.user.id, session.id, 'no_access', { need })
    return { response: fileNotFound() }
  }
  const access = await fileAccess(getDb(), id.data, session.user.id)
  const inBin = Boolean(access?.file.deletedAt)
  const deny = async (status: 404 | 403, reason: string, extra: Record<string, unknown> = {}) => {
    await recordAuditDenied(request, session, id.data, reason, { need, ...extra })
    return { response: status === 404 ? fileNotFound() : fail(403, 'forbidden', 'Peran Anda pada file ini tidak mengizinkan tindakan ini.', { role: access?.role }) }
  }
  if (!access) return deny(404, 'no_access')
  // A file in the bin is gone for the people it was shared with; only its owner still sees it.
  if (inBin && access.role !== 'owner') return deny(404, 'no_access')
  if (!roleAllows(access.role, need)) return deny(403, 'role_insufficient', { role: access.role })
  if (options.deleted === 'only' ? !inBin : inBin) {
    return { response: fail(404, inBin ? 'in_trash' : 'not_in_trash', inBin ? 'File ini ada di Sampah. Pulihkan dulu untuk membukanya.' : 'File ini tidak ada di Sampah.') }
  }
  return { ctx: guard.ctx, file: access.file, role: access.role }
}

async function recordAuditDenied(request: NextRequest, session: StudioContext['session'], fileId: string, reason: string, extra: Record<string, unknown>) {
  await recordAudit({
    actor: session.user.id,
    session: session.id,
    action: AuditAction.AccessDenied,
    result: 'denied',
    entity: { type: 'design_file', id: fileId },
    req: request,
    details: { method: request.method, path: request.nextUrl.pathname, reason, ...extra },
  })
}

/**
 * The body as bytes, or 'too_large' as soon as it passes max bytes (Content-Length is checked
 * first, so a large upload is refused before it is read).
 */
export async function readBodyLimited(request: Request, max: number): Promise<Buffer | 'too_large'> {
  const declared = Number(request.headers.get('content-length'))
  if (Number.isFinite(declared) && declared > max) return 'too_large'
  if (!request.body) return Buffer.alloc(0)
  const reader = request.body.getReader()
  const chunks: Uint8Array[] = []
  let size = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    size += value.length
    if (size > max) {
      await reader.cancel().catch(() => {})
      return 'too_large'
    }
    chunks.push(value)
  }
  return Buffer.concat(chunks)
}

export const tooLarge = (maxBytes: number) => fail(413, 'too_large', `Ukuran file melebihi batas ${Math.round(maxBytes / 1024 / 1024)} MB.`, { maxBytes })

/** ?version=N: a positive integer, null when absent, 'invalid' otherwise. */
export function versionParam(request: NextRequest): number | null | 'invalid' {
  const raw = request.nextUrl.searchParams.get('version')
  if (raw === null || raw === '') return null
  return /^[1-9]\d{0,8}$/.test(raw) ? Number(raw) : 'invalid'
}

export const invalidVersion = () => fail(400, 'invalid_request', 'Parameter version harus nomor versi (1, 2, 3, ...).')
export const versionNotFound = () => fail(404, 'version_not_found', 'Versi tersebut tidak ada untuk file ini.')

/** attachment; filename="..." with an ASCII fallback and the UTF-8 name (RFC 6266). */
export function attachmentName(name: string, extension: string) {
  const base = name.replace(/[\u0000-\u001f\u007f"\\/]/g, '_').trim() || 'desain'
  const ascii = base.normalize('NFKD').replace(/[^\x20-\x7e]/g, '_')
  return `attachment; filename="${ascii}${extension}"; filename*=UTF-8''${encodeURIComponent(base + extension)}`
}
