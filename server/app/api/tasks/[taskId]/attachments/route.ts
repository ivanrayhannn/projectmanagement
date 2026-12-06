import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { getDb } from '../../../../../db/client'
import { FILE_RULES } from '../../../../../domain/files/fileRules'
import { fileStore } from '../../../../../domain/files/fileStore'
import { issueReader } from '../../../../../http/reader'
import { recordId } from '../../../../../domain/ids'
import { addAttachment, listAttachments } from '../../../../../domain/tasks/attachments'
import { created, internalError, invalidFields, notFound, ok } from '../../../../../http/responses'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

const NOT_FOUND = 'No task with this id.'
// The form around a file adds a little; anything larger is refused before it is read.
const MAX_REQUEST_BYTES = FILE_RULES.maxFileBytes + 64 * 1024
const badForm = (status: 400 | 413, message: string) => NextResponse.json({ error: { code: 'invalid_file', message } }, { status })

/**
 * GET /api/tasks/{taskId}/attachments?viewedBy={userId}
 * The issue's files, oldest first: name, type, size, who uploaded it and when.
 */
export async function GET(request: NextRequest, { params }: { params: Promise<{ taskId: string }> }) {
  const id = recordId.safeParse((await params).taskId)
  if (!id.success) return notFound(NOT_FOUND)
  try {
    const db = getDb()
    const reader = await issueReader(db, request, id.data)
    if ('response' in reader) return reader.response
    const result = await listAttachments(db, id.data)
    return result ? ok(result) : notFound(NOT_FOUND)
  } catch (error) {
    return internalError('GET /api/tasks/{taskId}/attachments', 'The files could not be loaded. Try again.', error)
  }
}

/**
 * POST /api/tasks/{taskId}/attachments
 * Uploads one file as multipart/form-data: `file` and `uploadedBy` (a user id). PDF, Word (.docx),
 * Excel (.xlsx), PNG or JPG up to 25 MB, a name unique on the issue, and content that matches the
 * extension; else 422 with the reason on `file` (413 for a request over the limit). 201 with the file.
 */
export async function POST(request: Request, { params }: { params: Promise<{ taskId: string }> }) {
  const id = recordId.safeParse((await params).taskId)
  if (!id.success) return notFound(NOT_FOUND)
  if (Number(request.headers.get('content-length') ?? 0) > MAX_REQUEST_BYTES) return badForm(413, 'The file is larger than 25 MB.')

  let form: FormData
  try {
    form = await request.formData()
  } catch {
    return badForm(400, 'Send the file as multipart/form-data in the field "file", with "uploadedBy".')
  }
  const file = form.get('file')
  if (!(file instanceof File)) return badForm(400, 'Send the file as multipart/form-data in the field "file", with "uploadedBy".')
  const uploadedBy = z.uuid().safeParse(form.get('uploadedBy'))
  if (!uploadedBy.success) return invalidFields({ uploadedBy: 'Use the id of the person uploading.' })

  try {
    const result = await addAttachment(getDb(), fileStore(), id.data, { uploadedBy: uploadedBy.data, file })
    if (result.kind === 'not_found') return notFound(NOT_FOUND)
    if (result.kind === 'invalid') return invalidFields(result.errors)
    return created({ data: result.data })
  } catch (error) {
    return internalError('POST /api/tasks/{taskId}/attachments', 'The file could not be uploaded. Try again.', error)
  }
}
