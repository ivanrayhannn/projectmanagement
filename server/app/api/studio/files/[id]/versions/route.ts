import type { NextRequest } from 'next/server'
import { getDb } from '../../../../../../db/client'
import { listVersions } from '../../../../../../domain/designFiles/files'
import { finish, internal, json } from '../../../../../../http/studio'
import { fileGuard } from '../../../../../../http/studioFiles'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

/** GET /api/studio/files/{id}/versions: every version, newest first (number, origin, size, who, when, current?). */
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const access = await fileGuard(request, (await params).id, 'read')
    if ('response' in access) return access.response
    return finish(access.ctx, json({ data: await listVersions(getDb(), access.file.id, access.file.currentVersionId) }))
  } catch (error) {
    return internal('GET /api/studio/files/{id}/versions', error)
  }
}
