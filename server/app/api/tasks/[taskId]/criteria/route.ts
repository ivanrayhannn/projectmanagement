import { NextRequest } from 'next/server'
import { getDb } from '../../../../../db/client'
import { issueReader } from '../../../../../http/reader'
import { recordId } from '../../../../../domain/ids'
import { addCriterion, addCriterionBody, loadChecklist } from '../../../../../domain/tasks/criteria'
import { created, internalError, invalidBody, invalidFields, notFound, ok } from '../../../../../http/responses'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

const NOT_FOUND = 'No task with this id.'

/**
 * GET /api/tasks/{taskId}/criteria?viewedBy={userId}
 * The issue's acceptance criteria in order, each with who met it and when, and the met count.
 */
export async function GET(request: NextRequest, { params }: { params: Promise<{ taskId: string }> }) {
  const id = recordId.safeParse((await params).taskId)
  if (!id.success) return notFound(NOT_FOUND)
  try {
    const db = getDb()
    const reader = await issueReader(db, request, id.data)
    if ('response' in reader) return reader.response
    const result = await loadChecklist(db, id.data)
    return result.kind === 'ok' ? ok({ data: result.data }) : notFound(NOT_FOUND)
  } catch (error) {
    return internalError('GET /api/tasks/{taskId}/criteria', 'The acceptance criteria could not be loaded. Try again.', error)
  }
}

/**
 * POST /api/tasks/{taskId}/criteria
 * Adds a criterion at the end, not met (201, the whole checklist). 422 for a duplicate or when the
 * person may not change the issue.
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
  const body = addCriterionBody.safeParse(json)
  if (!body.success) return invalidBody(body.error)

  try {
    const result = await addCriterion(getDb(), id.data, body.data)
    if (result.kind === 'not_found') return notFound(NOT_FOUND)
    if (result.kind === 'invalid') return invalidFields(result.errors)
    return created({ data: result.data })
  } catch (error) {
    return internalError('POST /api/tasks/{taskId}/criteria', 'The criterion could not be added. Try again.', error)
  }
}
