import type { NextRequest } from 'next/server'
import { getDb } from '../../../../../../db/client'
import { listShares, putShare, removeShare, shareBody, unshareQuery } from '../../../../../../domain/designFiles/shares'
import { auditCtx, fail, finish, internal, invalid, json, notJson, readJson } from '../../../../../../http/studio'
import { fileGuard } from '../../../../../../http/studioFiles'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

type Params = { params: Promise<{ id: string }> }

/** GET /api/studio/files/{id}/shares (owner): who the file is shared with, and as what. */
export async function GET(request: NextRequest, { params }: Params) {
  try {
    const access = await fileGuard(request, (await params).id, 'manage')
    if ('response' in access) return access.response
    return finish(access.ctx, json({ data: await listShares(getDb(), access.file.id) }))
  } catch (error) {
    return internal('GET /api/studio/files/{id}/shares', error)
  }
}

/**
 * PUT /api/studio/files/{id}/shares { email, role: editor|viewer } (owner)
 * Shares the file with an active user, or changes their role. 201 when added, 200 when changed or
 * already so. 422 when no active user has that email, or it is the owner's own.
 */
export async function PUT(request: NextRequest, { params }: Params) {
  try {
    const access = await fileGuard(request, (await params).id, 'manage')
    if ('response' in access) return access.response
    const raw = await readJson(request)
    if (!raw.ok) return notJson()
    const input = shareBody.safeParse(raw.value)
    if (!input.success) return invalid(input.error)
    const result = await putShare(getDb(), access.file.id, access.file.ownerId, input.data, auditCtx(access.ctx))
    if (result.kind === 'no_user') return fail(422, 'invalid_fields', 'File tidak dapat dibagikan.', { fields: { email: 'Tidak ada user aktif dengan email ini.' } })
    if (result.kind === 'self') return fail(422, 'invalid_fields', 'File tidak dapat dibagikan.', { fields: { email: 'Anda pemilik file ini; tidak perlu membagikannya ke diri sendiri.' } })
    return finish(access.ctx, json({ data: { share: result.share, change: result.change } }, result.change === 'added' ? 201 : 200))
  } catch (error) {
    return internal('PUT /api/studio/files/{id}/shares', error)
  }
}

/** DELETE /api/studio/files/{id}/shares?email=... or ?userId=... (owner): stops sharing with that person. 404 when not shared. */
export async function DELETE(request: NextRequest, { params }: Params) {
  try {
    const access = await fileGuard(request, (await params).id, 'manage')
    if ('response' in access) return access.response
    const query = unshareQuery.safeParse(Object.fromEntries(request.nextUrl.searchParams))
    if (!query.success) return invalid(query.error)
    const removed = await removeShare(getDb(), access.file.id, query.data, auditCtx(access.ctx))
    if (!removed) return fail(404, 'share_not_found', 'File ini tidak dibagikan ke orang tersebut.')
    return finish(access.ctx, json({ data: { removed: true } }))
  } catch (error) {
    return internal('DELETE /api/studio/files/{id}/shares', error)
  }
}
