import type { NextRequest } from 'next/server'
import { getDb } from '../../../../../db/client'
import { permissionsOf } from '../../../../../domain/designFiles/access'
import { deleteFile, fileSummary, renameFile, renameFileBody } from '../../../../../domain/designFiles/files'
import { auditCtx, finish, internal, invalid, json, notJson, readJson } from '../../../../../http/studio'
import { fileGuard } from '../../../../../http/studioFiles'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

type Params = { params: Promise<{ id: string }> }

/** GET /api/studio/files/{id}: the file (as in the list) with my role and what I may do. */
export async function GET(request: NextRequest, { params }: Params) {
  try {
    const access = await fileGuard(request, (await params).id, 'read')
    if ('response' in access) return access.response
    const file = await fileSummary(getDb(), access.file.id, access.ctx.session.user.id)
    return finish(access.ctx, json({ data: { file, permissions: permissionsOf(access.role) } }))
  } catch (error) {
    return internal('GET /api/studio/files/{id}', error)
  }
}

/** PATCH /api/studio/files/{id} { name } (owner): renames the file. */
export async function PATCH(request: NextRequest, { params }: Params) {
  try {
    const access = await fileGuard(request, (await params).id, 'manage')
    if ('response' in access) return access.response
    const raw = await readJson(request)
    if (!raw.ok) return notJson()
    const input = renameFileBody.safeParse(raw.value)
    if (!input.success) return invalid(input.error)
    const file = await renameFile(getDb(), access.file.id, access.file.name, input.data.name, auditCtx(access.ctx))
    return finish(access.ctx, json({ data: { file } }))
  } catch (error) {
    return internal('PATCH /api/studio/files/{id}', error)
  }
}

/** DELETE /api/studio/files/{id} (owner): moves the file to the bin (GET files?scope=trash, POST files/{id}/restore). */
export async function DELETE(request: NextRequest, { params }: Params) {
  try {
    const access = await fileGuard(request, (await params).id, 'manage')
    if ('response' in access) return access.response
    const file = await deleteFile(getDb(), access.file.id, access.file.name, auditCtx(access.ctx))
    return finish(access.ctx, json({ data: { file } }))
  } catch (error) {
    return internal('DELETE /api/studio/files/{id}', error)
  }
}
