import type { NextRequest } from 'next/server'
import { getDb } from '../../../../../../db/client'
import { restoreFile } from '../../../../../../domain/designFiles/files'
import { auditCtx, finish, internal, json } from '../../../../../../http/studio'
import { fileGuard } from '../../../../../../http/studioFiles'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

/** POST /api/studio/files/{id}/restore (owner): takes a file out of the bin. 404 not_in_trash when it is not there. */
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const access = await fileGuard(request, (await params).id, 'manage', { deleted: 'only' })
    if ('response' in access) return access.response
    const file = await restoreFile(getDb(), access.file.id, access.file.name, auditCtx(access.ctx))
    return finish(access.ctx, json({ data: { file } }))
  } catch (error) {
    return internal('POST /api/studio/files/{id}/restore', error)
  }
}
