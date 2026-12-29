import type { NextRequest } from 'next/server'
import { getDb } from '../../../../../../db/client'
import { listImportReports } from '../../../../../../domain/designFiles/files'
import { finish, internal, json } from '../../../../../../http/studio'
import { fileGuard } from '../../../../../../http/studioFiles'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

/** GET /api/studio/files/{id}/import-report: the file's import reports, newest first (empty for a file made in FigCraft). */
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const access = await fileGuard(request, (await params).id, 'read')
    if ('response' in access) return access.response
    return finish(access.ctx, json({ data: await listImportReports(getDb(), access.file.id) }))
  } catch (error) {
    return internal('GET /api/studio/files/{id}/import-report', error)
  }
}
