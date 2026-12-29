import { NextResponse, type NextRequest } from 'next/server'
import { getDb } from '../../../../../../db/client'
import { AuditAction } from '../../../../../../domain/audit/actions'
import { recordAudit } from '../../../../../../domain/audit/record'
import { saveVersion, versionContent } from '../../../../../../domain/designFiles/files'
import { checkFigcraft, MAX_DESIGN_FILE_BYTES } from '../../../../../../domain/designFiles/figcraftZip'
import { auditCtx, fail, finish, internal, json } from '../../../../../../http/studio'
import { attachmentName, fileGuard, invalidVersion, readBodyLimited, tooLarge, versionNotFound, versionParam } from '../../../../../../http/studioFiles'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

type Params = { params: Promise<{ id: string }> }

/**
 * GET /api/studio/files/{id}/content?version=N&purpose=open|download
 * The .figcraft bytes of version N (default: the current version), as application/zip with
 * X-Version-No and ETag (its SHA-256). purpose=open is the editor opening the file (logged as
 * file.opened); anything else is a download (file.downloaded).
 */
export async function GET(request: NextRequest, { params }: Params) {
  try {
    const access = await fileGuard(request, (await params).id, 'read')
    if ('response' in access) return access.response
    const no = versionParam(request)
    if (no === 'invalid') return invalidVersion()
    const version = await versionContent(getDb(), access.file.id, no, access.file.currentVersionId)
    if (!version) return versionNotFound()
    const opening = request.nextUrl.searchParams.get('purpose') === 'open'
    await recordAudit({
      ...auditCtx(access.ctx),
      action: opening ? AuditAction.FileOpened : AuditAction.FileDownloaded,
      entity: { type: 'design_file', id: access.file.id },
      details: { versionNo: version.no, size: version.content.length, role: access.role },
    })
    return finish(
      access.ctx,
      new NextResponse(new Uint8Array(version.content), {
        headers: {
          'Content-Type': 'application/zip',
          'Content-Length': String(version.content.length),
          'Content-Disposition': attachmentName(access.file.name, '.figcraft'),
          'X-Version-No': String(version.no),
          ETag: `"${version.sha256}"`,
          'Cache-Control': 'private, no-store',
        },
      }),
    )
  } catch (error) {
    return internal('GET /api/studio/files/{id}/content', error)
  }
}

/**
 * PUT /api/studio/files/{id}/content (owner, editor)
 * Body: the .figcraft bytes (at most 50 MB). Header If-Match: the version number the edit started
 * from. 201 { version } for a new version; 200 { version, unchanged: true } when the content is
 * identical to the current version (no new version); 409 version_conflict with currentVersion when
 * someone saved in between; 428 without If-Match; 413 too large; 422 not a valid .figcraft.
 */
export async function PUT(request: NextRequest, { params }: Params) {
  try {
    const access = await fileGuard(request, (await params).id, 'write')
    if ('response' in access) return access.response
    const ifMatch = request.headers.get('if-match')?.trim().replace(/^W\//, '').replace(/^"(.*)"$/, '$1')
    if (!ifMatch) return fail(428, 'precondition_required', 'Sertakan header If-Match berisi nomor versi yang sedang Anda edit.')
    if (!/^[1-9]\d{0,8}$/.test(ifMatch)) return fail(400, 'invalid_request', 'If-Match harus nomor versi (1, 2, 3, ...).')
    const body = await readBodyLimited(request, MAX_DESIGN_FILE_BYTES)
    if (body === 'too_large') return tooLarge(MAX_DESIGN_FILE_BYTES)
    const check = checkFigcraft(body)
    if (!check.ok) return fail(422, 'invalid_file', check.message, { reason: check.reason })
    const result = await saveVersion(getDb(), access.file.id, Number(ifMatch), body, check.thumbnail, auditCtx(access.ctx))
    if (result.kind === 'conflict') {
      return finish(
        access.ctx,
        fail(409, 'version_conflict', 'File ini sudah disimpan orang lain setelah Anda mulai mengedit. Muat versi terbaru lalu ulangi perubahan Anda.', { currentVersion: result.current }),
      )
    }
    if (result.kind === 'unchanged') return finish(access.ctx, json({ data: { version: result.version, unchanged: true } }))
    return finish(access.ctx, json({ data: { version: result.version, unchanged: false } }, 201))
  } catch (error) {
    return internal('PUT /api/studio/files/{id}/content', error)
  }
}
