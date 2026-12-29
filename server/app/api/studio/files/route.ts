import type { NextRequest } from 'next/server'
import { getDb } from '../../../../db/client'
import { createFile, createFileBody, listFiles, listScope } from '../../../../domain/designFiles/files'
import { auditCtx, finish, internal, invalid, json, notJson, readJson, studioSession } from '../../../../http/studio'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

/**
 * GET /api/studio/files?scope=mine|shared|trash (default mine)
 * The design files for the Home grid: name, owner, my role, current version (number, date, who
 * saved it), thumbnail URL and source. trash: my files in the bin.
 */
export async function GET(request: NextRequest) {
  try {
    const guard = await studioSession(request)
    if ('response' in guard) return guard.response
    const scope = listScope.safeParse(request.nextUrl.searchParams.get('scope') ?? 'mine')
    if (!scope.success) return invalid(scope.error)
    return finish(guard.ctx, json({ data: await listFiles(getDb(), guard.ctx.session.user.id, scope.data) }))
  } catch (error) {
    return internal('GET /api/studio/files', error)
  }
}

/**
 * POST /api/studio/files { name }
 * A new empty design file (version 1 is an empty FigCraft document), owned by the caller. 201.
 */
export async function POST(request: NextRequest) {
  try {
    const guard = await studioSession(request)
    if ('response' in guard) return guard.response
    const raw = await readJson(request)
    if (!raw.ok) return notJson()
    const input = createFileBody.safeParse(raw.value)
    if (!input.success) return invalid(input.error)
    const file = await createFile(getDb(), input.data.name, auditCtx(guard.ctx))
    return finish(guard.ctx, json({ data: { file } }, 201))
  } catch (error) {
    return internal('POST /api/studio/files', error)
  }
}
