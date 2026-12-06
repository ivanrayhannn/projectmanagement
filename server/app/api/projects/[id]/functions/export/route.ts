import { getDb } from '../../../../../../db/client'
import { buildFunctionExport, XLSX_TYPE } from '../../../../../../domain/functions/functionWorkbook'
import { projectId } from '../../../../../../domain/ids'
import { download } from '../../../../../../http/files'
import { internalError, notFound } from '../../../../../../http/responses'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

/**
 * GET /api/projects/{id}/functions/export
 * The project's Function List as .xlsx, in the import layout so it can be edited and uploaded
 * again: one row per function with rolled-up figures, dropdowns and an Instructions sheet.
 */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const parsed = projectId.safeParse((await params).id)
  if (!parsed.success) return notFound('No project with this id.')
  try {
    const file = await buildFunctionExport(getDb(), parsed.data)
    return file ? download(file.bytes, file.fileName, XLSX_TYPE) : notFound('No project with this id.')
  } catch (error) {
    return internalError('GET /api/projects/{id}/functions/export', 'The export could not be made. Try again.', error)
  }
}
