import { NextRequest } from 'next/server'
import { getDb } from '../../../../../db/client'
import { issueReader } from '../../../../../http/reader'
import { recordId } from '../../../../../domain/ids'
import { addComment, commentBody, listComments } from '../../../../../domain/tasks/comments'
import { created, internalError, invalidBody, invalidFields, notFound, ok } from '../../../../../http/responses'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

const NOT_FOUND = 'No task with this id.'

/**
 * GET /api/tasks/{taskId}/comments?viewedBy={userId}
 * The issue's comments, oldest first: body, author, the people mentioned and when it was posted.
 */
export async function GET(request: NextRequest, { params }: { params: Promise<{ taskId: string }> }) {
  const id = recordId.safeParse((await params).taskId)
  if (!id.success) return notFound(NOT_FOUND)
  try {
    const db = getDb()
    const reader = await issueReader(db, request, id.data)
    if ('response' in reader) return reader.response
    const result = await listComments(db, id.data)
    return result ? ok(result) : notFound(NOT_FOUND)
  } catch (error) {
    return internalError('GET /api/tasks/{taskId}/comments', 'The comments could not be loaded. Try again.', error)
  }
}

/**
 * POST /api/tasks/{taskId}/comments
 * Posts a comment with the people @mentioned (201). The answer's `notify` lists who is to be told:
 * everyone mentioned except the author. 422 when the author may not change the issue, or a person
 * mentioned is unknown or cannot see the issue.
 */
export async function POST(request: Request, { params }: { params: Promise<{ taskId: string }> }) {
  const id = recordId.safeParse((await params).taskId)
  if (!id.success) return notFound(NOT_FOUND)

  let json: unknown
  try {
    json = await request.json()
  } catch {
    return invalidBody()
  }
  const body = commentBody.safeParse(json)
  if (!body.success) return invalidBody(body.error)

  try {
    const result = await addComment(getDb(), id.data, body.data)
    if (result.kind === 'not_found') return notFound(NOT_FOUND)
    if (result.kind === 'invalid') return invalidFields(result.errors)
    return created({ data: result.data })
  } catch (error) {
    return internalError('POST /api/tasks/{taskId}/comments', 'The comment could not be posted. Try again.', error)
  }
}
