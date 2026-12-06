import { NextRequest } from 'next/server'
import { getDb } from '../../../../../../db/client'
import { recordId } from '../../../../../../domain/ids'
import { searchParamsObject } from '../../../../../../domain/portfolio/projectQuery'
import { removeCriterion, removeCriterionQuery, updateCriterion, updateCriterionBody } from '../../../../../../domain/tasks/criteria'
import { internalError, invalidBody, invalidFields, invalidQuery, notFound, ok } from '../../../../../../http/responses'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

const NOT_FOUND = 'No acceptance criterion with this id on the task.'

async function ids(params: Promise<{ taskId: string; criterionId: string }>) {
  const raw = await params
  const task = recordId.safeParse(raw.taskId)
  const criterion = recordId.safeParse(raw.criterionId)
  return task.success && criterion.success ? { taskId: task.data, criterionId: criterion.data } : null
}

/**
 * PATCH /api/tasks/{taskId}/criteria/{criterionId}
 * Ticks or unticks a criterion (`met`, recording who met it and when) and/or rewords it (`text`).
 * Answers the whole checklist.
 */
export async function PATCH(request: Request, { params }: { params: Promise<{ taskId: string; criterionId: string }> }) {
  const found = await ids(params)
  if (!found) return notFound(NOT_FOUND)

  let json: unknown
  try {
    json = await request.json()
  } catch {
    return invalidBody()
  }
  const body = updateCriterionBody.safeParse(json)
  if (!body.success) return invalidBody(body.error)

  try {
    const result = await updateCriterion(getDb(), found.taskId, found.criterionId, body.data)
    if (result.kind === 'not_found') return notFound(NOT_FOUND)
    if (result.kind === 'invalid') return invalidFields(result.errors)
    return ok({ data: result.data })
  } catch (error) {
    return internalError('PATCH /api/tasks/{taskId}/criteria/{criterionId}', 'The criterion could not be saved. Try again.', error)
  }
}

/**
 * DELETE /api/tasks/{taskId}/criteria/{criterionId}?changedBy={userId}
 * Removes a criterion that no longer applies. Answers the whole checklist.
 */
export async function DELETE(request: NextRequest, { params }: { params: Promise<{ taskId: string; criterionId: string }> }) {
  const found = await ids(params)
  if (!found) return notFound(NOT_FOUND)
  const query = removeCriterionQuery.safeParse(searchParamsObject(request.nextUrl.searchParams))
  if (!query.success) return invalidQuery(query.error)

  try {
    const result = await removeCriterion(getDb(), found.taskId, found.criterionId, query.data.changedBy)
    if (result.kind === 'not_found') return notFound(NOT_FOUND)
    if (result.kind === 'invalid') return invalidFields(result.errors)
    return ok({ data: result.data })
  } catch (error) {
    return internalError('DELETE /api/tasks/{taskId}/criteria/{criterionId}', 'The criterion could not be removed. Try again.', error)
  }
}
