import type { NextRequest } from 'next/server'
import { getDb } from '../../../../../db/client'
import { AuditAction } from '../../../../../domain/audit/actions'
import { recordAudit } from '../../../../../domain/audit/record'
import { convertFigBytes, FigImportError } from '../../../../../domain/designFiles/convertFig'
import { checkFigcraft, detectDesignFormat, MAX_DESIGN_FILE_BYTES } from '../../../../../domain/designFiles/figcraftZip'
import { fileNameSchema, importFile } from '../../../../../domain/designFiles/files'
import { auditCtx, fail, finish, internal, invalid, studioSession, json, type StudioContext } from '../../../../../http/studio'
import { readBodyLimited, tooLarge } from '../../../../../http/studioFiles'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

// Room for the multipart boundaries and the name field around a file of the maximum size.
const MULTIPART_OVERHEAD = 64 * 1024

/**
 * POST /api/studio/files/import (multipart/form-data: file, optional name)
 * A .figcraft is stored as it is; a Figma .fig is converted with the FigCraft engine first, and
 * what it could not read goes into the import report (warnings). What the file is comes from its
 * bytes, not its extension. 201 { file, importReport }. 413 over 50 MB, 422 not a .figcraft or .fig
 * (or a .fig FigCraft cannot read), 504 when the conversion takes too long.
 */
export async function POST(request: NextRequest) {
  try {
    const guard = await studioSession(request)
    if ('response' in guard) return guard.response
    const { ctx } = guard
    const contentType = request.headers.get('content-type') ?? ''
    if (!contentType.toLowerCase().startsWith('multipart/form-data')) return fail(400, 'invalid_body', 'Kirim file sebagai multipart/form-data dengan field "file".')
    const raw = await readBodyLimited(request, MAX_DESIGN_FILE_BYTES + MULTIPART_OVERHEAD)
    if (raw === 'too_large') return refuse(ctx, tooLarge(MAX_DESIGN_FILE_BYTES), 'too_large', {})
    let form: FormData
    try {
      form = await new Response(new Uint8Array(raw), { headers: { 'content-type': contentType } }).formData()
    } catch {
      return fail(400, 'invalid_body', 'Body multipart tidak dapat dibaca.')
    }
    const upload = form.get('file')
    if (!upload || typeof upload === 'string') return fail(400, 'invalid_body', 'Field "file" wajib berisi file.')
    const sourceFilename = (upload.name || 'tanpa-nama').replace(/[\u0000-\u001f\u007f]/g, '').slice(0, 255) || 'tanpa-nama'
    if (upload.size > MAX_DESIGN_FILE_BYTES) return refuse(ctx, tooLarge(MAX_DESIGN_FILE_BYTES), 'too_large', { sourceFilename, size: upload.size })

    const rawName = form.get('name')
    const fallback = sourceFilename.replace(/\.(figcraft|fig)$/i, '').trim() || 'Desain impor'
    const name = fileNameSchema.safeParse(typeof rawName === 'string' && rawName.trim() ? rawName : fallback.slice(0, 200))
    if (!name.success) return invalid(name.error)

    const bytes = Buffer.from(await upload.arrayBuffer())
    const format = detectDesignFormat(bytes)
    const facts = { sourceFilename, size: bytes.length }
    if (!format) {
      return refuse(ctx, fail(422, 'invalid_file', 'File bukan .figcraft atau file Figma .fig yang valid (isinya tidak dikenali, apa pun ekstensinya).'), 'unknown_format', facts)
    }

    let content: Buffer = bytes
    let warnings: unknown[] = []
    if (format === 'fig') {
      try {
        const converted = await convertFigBytes(bytes)
        content = converted.content
        warnings = converted.unreadable
      } catch (error) {
        if (!(error instanceof FigImportError)) throw error
        if (error.code === 'timeout') return refuse(ctx, fail(504, 'conversion_timeout', `${error.message} Coba file yang lebih kecil.`), 'conversion_timeout', { ...facts, format })
        if (error.code === 'unreadable') return refuse(ctx, fail(422, 'invalid_file', `File Figma tidak dapat dibaca FigCraft: ${error.message}`), 'fig_unreadable', { ...facts, format })
        throw error
      }
      if (content.length > MAX_DESIGN_FILE_BYTES) return refuse(ctx, tooLarge(MAX_DESIGN_FILE_BYTES), 'converted_too_large', { ...facts, format })
    }
    const check = checkFigcraft(content)
    if (!check.ok) return refuse(ctx, fail(422, 'invalid_file', check.message, { reason: check.reason }), check.reason, { ...facts, format })

    const result = await importFile(
      getDb(),
      { name: name.data, sourceFilename, sourceFormat: format, sourceSize: bytes.length, content, thumbnail: check.thumbnail, warnings },
      auditCtx(ctx),
    )
    return finish(ctx, json({ data: result }, 201))
  } catch (error) {
    return internal('POST /api/studio/files/import', error)
  }
}

/** A refused import is still logged (file.imported, result failure), without the file. */
async function refuse(ctx: StudioContext, response: Response, reason: string, details: Record<string, unknown>) {
  await recordAudit({ ...auditCtx(ctx), action: AuditAction.FileImported, result: 'failure', details: { reason, ...details } })
  return response
}
