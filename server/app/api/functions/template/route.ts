import { getDb } from '../../../../db/client'
import { buildFunctionTemplate, XLSX_TYPE } from '../../../../domain/functions/functionWorkbook'
import { download } from '../../../../http/files'
import { internalError } from '../../../../http/responses'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

/**
 * GET /api/functions/template
 * Blank Function List import template: the import columns, three example rows, dropdowns for
 * type, complexity, PIC and status, and an Instructions sheet.
 */
export async function GET() {
  try {
    const file = await buildFunctionTemplate(getDb())
    return download(file.bytes, file.fileName, XLSX_TYPE)
  } catch (error) {
    return internalError('GET /api/functions/template', 'The template could not be made. Try again.', error)
  }
}
