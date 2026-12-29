import type { NextRequest } from 'next/server'
import { getDb } from '../../../../../../../../db/client'
import { restoreVersion } from '../../../../../../../../domain/designFiles/files'
import { auditCtx, finish, internal, json } from '../../../../../../../../http/studio'
import { fileGuard, versionNotFound } from '../../../../../../../../http/studioFiles'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

/** POST /api/studio/files/{id}/versions/{no}/restore (owner, editor): copies version no into a new current version. 201. */
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string; no: string }> }) {
  try {
    const { id, no } = await params
    const access = await fileGuard(request, id, 'write')
    if ('response' in access) return access.response
    if (!/^[1-9]\d{0,8}$/.test(no)) return versionNotFound()
    const version = await restoreVersion(getDb(), access.file.id, Number(no), auditCtx(access.ctx))
    if (!version) return versionNotFound()
    return finish(access.ctx, json({ data: { version } }, 201))
  } catch (error) {
    return internal('POST /api/studio/files/{id}/versions/{no}/restore', error)
  }
}
