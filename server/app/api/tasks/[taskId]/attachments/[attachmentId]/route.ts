import { NextRequest } from 'next/server'
import { z } from 'zod'
import { getDb } from '../../../../../../db/client'
import { fileStore } from '../../../../../../domain/files/fileStore'
import { issueReader } from '../../../../../../http/reader'
import { recordId } from '../../../../../../domain/ids'
import { searchParamsObject } from '../../../../../../domain/portfolio/projectQuery'
import { readAttachment, removeAttachment } from '../../../../../../domain/tasks/attachments'
import { internalError, invalidFields, invalidQuery, notFound, ok } from '../../../../../../http/responses'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

const NOT_FOUND = 'No file with this id on the task.'

async function ids(params: Promise<{ taskId: string; attachmentId: string }>) {
  const raw = await params
  const task = recordId.safeParse(raw.taskId)
  const attachment = recordId.safeParse(raw.attachmentId)
  return task.success && attachment.success ? { taskId: task.data, attachmentId: attachment.data } : null
}

// A download name every browser accepts: plain ASCII as the fallback, the real name encoded beside it.
const disposition = (name: string) => `attachment; filename="${name.replace(/[^\w. -]/g, '_')}"; filename*=UTF-8''${encodeURIComponent(name)}`

/**
 * GET /api/tasks/{taskId}/attachments/{attachmentId}?viewedBy={userId}
 * Downloads the file, with its stored type and name.
 */
export async function GET(request: NextRequest, { params }: { params: Promise<{ taskId: string; attachmentId: string }> }) {
  const found = await ids(params)
  if (!found) return notFound(NOT_FOUND)
  try {
    const db = getDb()
    const reader = await issueReader(db, request, found.taskId, NOT_FOUND)
    if ('response' in reader) return reader.response
    const file = await readAttachment(db, fileStore(), found.taskId, found.attachmentId)
    if (!file) return notFound(NOT_FOUND)
    return new Response(file.bytes as BodyInit, {
      headers: {
        'Content-Type': file.mimeType,
        'Content-Length': String(file.bytes.byteLength),
        'Content-Disposition': disposition(file.fileName),
        'X-Content-Type-Options': 'nosniff',
        'Cache-Control': 'private, no-store',
      },
    })
  } catch (error) {
    return internalError('GET /api/tasks/{taskId}/attachments/{attachmentId}', 'The file could not be read. Try again.', error)
  }
}

/**
 * DELETE /api/tasks/{taskId}/attachments/{attachmentId}?changedBy={userId}
 * Removes the file from the issue and from storage.
 */
export async function DELETE(request: NextRequest, { params }: { params: Promise<{ taskId: string; attachmentId: string }> }) {
  const found = await ids(params)
  if (!found) return notFound(NOT_FOUND)
  const query = z.object({ changedBy: z.uuid({ message: 'Use the id of the person removing the file.' }) }).strict().safeParse(searchParamsObject(request.nextUrl.searchParams))
  if (!query.success) return invalidQuery(query.error)
  try {
    const result = await removeAttachment(getDb(), fileStore(), found.taskId, found.attachmentId, query.data.changedBy)
    if (result.kind === 'not_found') return notFound(NOT_FOUND)
    if (result.kind === 'invalid') return invalidFields(result.errors)
    return ok({ data: result.data })
  } catch (error) {
    return internalError('DELETE /api/tasks/{taskId}/attachments/{attachmentId}', 'The file could not be removed. Try again.', error)
  }
}
