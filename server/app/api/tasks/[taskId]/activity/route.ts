import { NextRequest } from 'next/server'
import { getDb } from '../../../../../db/client'
import { historyQuery, taskHistory } from '../../../../../domain/activity/history'
import { issueReader, otherParams } from '../../../../../http/reader'
import { recordId } from '../../../../../domain/ids'
import { internalError, invalidFields, invalidQuery, notFound, ok } from '../../../../../http/responses'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

const NOT_FOUND = 'No task with this id.'

/**
 * GET /api/tasks/{taskId}/activity?viewedBy={userId}&kind=status&person={userId}&limit=10&before={entryId}
 * The issue's history, newest first and grouped by day (WIB): what changed, who changed it and when.
 * `kind` is a filter group, `person` who made the change; `groups` and `people` list every group and
 * person the issue has, each counted under the other filter. `next` is the `before` of the next page.
 */
export async function GET(request: NextRequest, { params }: { params: Promise<{ taskId: string }> }) {
  const id = recordId.safeParse((await params).taskId)
  if (!id.success) return notFound(NOT_FOUND)
  const query = historyQuery.safeParse(otherParams(request))
  if (!query.success) return invalidQuery(query.error)
  try {
    const db = getDb()
    const reader = await issueReader(db, request, id.data)
    if ('response' in reader) return reader.response
    const result = await taskHistory(db, id.data, query.data)
    if (result.kind === 'not_found') return notFound(NOT_FOUND)
    if (result.kind === 'invalid') return invalidFields(result.errors)
    return ok({ data: result.data })
  } catch (error) {
    return internalError('GET /api/tasks/{taskId}/activity', 'The history could not be loaded. Try again.', error)
  }
}
