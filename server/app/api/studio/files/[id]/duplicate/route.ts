import type { NextRequest } from 'next/server'
import { getDb } from '../../../../../../db/client'
import { duplicateFile, duplicateFileBody } from '../../../../../../domain/designFiles/files'
import { auditCtx, finish, internal, invalid, json, notJson } from '../../../../../../http/studio'
import { fileGuard, fileNotFound } from '../../../../../../http/studioFiles'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

/**
 * POST /api/studio/files/{id}/duplicate { name? } (owner, editor, viewer): a new file of the caller
 * from the current version of this one, default name "Salinan <name>". 201 { data: { file } }.
 * Anyone who may open a file may copy it, the same as downloading it.
 */
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const access = await fileGuard(request, (await params).id, 'read')
    if ('response' in access) return access.response
    // The body is optional: no body means the default name.
    const text = await request.text()
    let body: unknown = {}
    if (text.trim()) {
      try {
        body = JSON.parse(text)
      } catch {
        return notJson()
      }
    }
    const input = duplicateFileBody.safeParse(body)
    if (!input.success) return invalid(input.error)
    const name = input.data.name ?? `Salinan ${access.file.name}`.slice(0, 200)
    const file = await duplicateFile(getDb(), access.file, name, auditCtx(access.ctx))
    if (!file) return fileNotFound()
    return finish(access.ctx, json({ data: { file } }, 201))
  } catch (error) {
    return internal('POST /api/studio/files/{id}/duplicate', error)
  }
}
