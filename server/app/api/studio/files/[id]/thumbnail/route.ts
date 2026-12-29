import { NextResponse, type NextRequest } from 'next/server'
import { getDb } from '../../../../../../db/client'
import { versionThumbnail } from '../../../../../../domain/designFiles/files'
import { fail, finish, internal } from '../../../../../../http/studio'
import { fileGuard, invalidVersion, versionNotFound, versionParam } from '../../../../../../http/studioFiles'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

/**
 * GET /api/studio/files/{id}/thumbnail?version=N
 * thumbnail.png of version N (default: current). ETag is the version's SHA-256; If-None-Match
 * answers 304. A numbered version never changes, so it may be cached privately for a year.
 */
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const access = await fileGuard(request, (await params).id, 'read')
    if ('response' in access) return access.response
    const no = versionParam(request)
    if (no === 'invalid') return invalidVersion()
    const version = await versionThumbnail(getDb(), access.file.id, no, access.file.currentVersionId)
    if (!version) return versionNotFound()
    if (!version.thumbnail) return fail(404, 'no_thumbnail', 'Versi ini tidak punya thumbnail.')
    const etag = `"${version.sha256}"`
    const headers = { ETag: etag, 'Cache-Control': no === null ? 'private, no-cache' : 'private, max-age=31536000, immutable', Vary: 'Cookie' }
    const match = request.headers.get('if-none-match')
    if (match && match.split(',').some(t => t.trim().replace(/^W\//, '') === etag)) return finish(access.ctx, new NextResponse(null, { status: 304, headers }))
    return finish(access.ctx, new NextResponse(new Uint8Array(version.thumbnail), { headers: { ...headers, 'Content-Type': 'image/png', 'Content-Length': String(version.thumbnail.length) } }))
  } catch (error) {
    return internal('GET /api/studio/files/{id}/thumbnail', error)
  }
}
