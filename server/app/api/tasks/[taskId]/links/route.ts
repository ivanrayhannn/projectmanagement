import { NextRequest } from 'next/server'
import { getDb } from '../../../../../db/client'
import { issueReader } from '../../../../../http/reader'
import { recordId } from '../../../../../domain/ids'
import { addLink, linkBody, listLinks } from '../../../../../domain/tasks/links'
import { conflict, created, internalError, invalidBody, invalidFields, notFound, ok } from '../../../../../http/responses'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

const NOT_FOUND = 'No task with this id.'

/**
 * GET /api/tasks/{taskId}/links?viewedBy={userId}
 * The issue's links as it reads them (blocks, is blocked by, relates to, duplicates, is duplicated
 * by), each with the other issue's code, title, type, status and priority.
 */
export async function GET(request: NextRequest, { params }: { params: Promise<{ taskId: string }> }) {
  const id = recordId.safeParse((await params).taskId)
  if (!id.success) return notFound(NOT_FOUND)
  try {
    const db = getDb()
    const reader = await issueReader(db, request, id.data)
    if ('response' in reader) return reader.response
    const result = await listLinks(db, id.data, reader.viewerId)
    return result ? ok(result) : notFound(NOT_FOUND)
  } catch (error) {
    return internalError('GET /api/tasks/{taskId}/links', 'The linked issues could not be loaded. Try again.', error)
  }
}

/**
 * POST /api/tasks/{taskId}/links
 * Links the issue to another (`target`: its id or code) as `kind` reads from this issue (201).
 * 409 `already_linked` for a pair that is linked already; 422 for the issue itself, an unknown
 * issue, one the person cannot see, or a person who may not change the issue.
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
  const body = linkBody.safeParse(json)
  if (!body.success) return invalidBody(body.error)

  try {
    const result = await addLink(getDb(), id.data, body.data)
    if (result.kind === 'not_found') return notFound(NOT_FOUND)
    if (result.kind === 'invalid') return invalidFields(result.errors)
    if (result.kind === 'conflict') return conflict(result.code, result.message)
    return created({ data: result.data })
  } catch (error) {
    return internalError('POST /api/tasks/{taskId}/links', 'The issues could not be linked. Try again.', error)
  }
}
