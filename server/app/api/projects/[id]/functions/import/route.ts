import { NextResponse } from 'next/server'
import { getDb } from '../../../../../../db/client'
import { applyImport, findFunctionSheet, MAX_IMPORT_ROWS, previewImport, type ImportSummary } from '../../../../../../domain/functions/functionImport'
import { projectId } from '../../../../../../domain/ids'
import { internalError, notFound, ok } from '../../../../../../http/responses'
import { readWorkbook, WorkbookError } from '../../../../../../lib/xlsx'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

const MAX_BYTES = 5 * 1024 * 1024
const NOT_FOUND = 'No project with this id.'

const invalidFile = (status: 400 | 413 | 422, message: string) => NextResponse.json({ error: { code: 'invalid_file', message } }, { status })

// Rows as the import screen lists them; the plan behind each row stays on the server.
const present = (summary: ImportSummary) => ({
  counts: summary.counts,
  newModules: summary.newModules,
  rows: summary.rows.map(({ plan: _plan, ...row }) => row),
})

/**
 * POST /api/projects/{id}/functions/import
 * Imports a Function List from an Excel workbook sent as multipart form field `file` (.xlsx, up to
 * 5 MB, 2,000 rows). Every row is checked with the edit rules; valid new and changed rows are saved
 * in one transaction and the project rolled up. With ?dryRun=true nothing is saved: the answer is
 * the same check, for a preview. Rows with errors are never saved and are listed with their messages.
 */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const parsed = projectId.safeParse((await params).id)
  if (!parsed.success) return notFound(NOT_FOUND)
  const dryRun = ['true', '1'].includes(new URL(request.url).searchParams.get('dryRun') ?? '')

  let file: FormDataEntryValue | null
  try {
    file = (await request.formData()).get('file')
  } catch {
    return invalidFile(400, 'Send the workbook as multipart/form-data in the field "file".')
  }
  if (!(file instanceof File)) return invalidFile(400, 'Send the workbook as multipart/form-data in the field "file".')
  if (file.size > MAX_BYTES) return invalidFile(413, 'The workbook is larger than 5 MB. Remove other sheets or pictures and try again.')

  let found: ReturnType<typeof findFunctionSheet>
  try {
    found = findFunctionSheet(readWorkbook(new Uint8Array(await file.arrayBuffer())))
  } catch (error) {
    if (error instanceof WorkbookError) return invalidFile(422, error.message)
    throw error
  }
  if (!found) return invalidFile(422, `No sheet in ${file.name} has the Function List headers (Module, Code, Function name, …).`)
  if (found.rows.length > MAX_IMPORT_ROWS) return invalidFile(422, `The sheet has ${found.rows.length} rows. Import at most ${MAX_IMPORT_ROWS.toLocaleString('en-US')} at a time.`)

  try {
    const source = { fileName: file.name, sheetName: found.sheetName, rows: found.rows.length }
    if (dryRun) {
      const summary = await previewImport(getDb(), parsed.data, found.rows)
      return summary ? ok({ data: { source, ...present(summary), applied: null } }) : notFound(NOT_FOUND)
    }
    const result = await applyImport(getDb(), parsed.data, found.rows)
    return result ? ok({ data: { source, ...present(result), applied: result.applied } }) : notFound(NOT_FOUND)
  } catch (error) {
    return internalError('POST /api/projects/{id}/functions/import', 'The import could not be saved. Nothing was changed. Try again.', error)
  }
}
