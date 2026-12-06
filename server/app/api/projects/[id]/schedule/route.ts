import type { NextRequest } from 'next/server'
import { getDb } from '../../../../../db/client'
import { projectId } from '../../../../../domain/ids'
import { searchParamsObject } from '../../../../../domain/portfolio/projectQuery'
import { loadGanttTimeline, scheduleQuery } from '../../../../../domain/schedule/loadSchedule'
import { internalError, invalidQuery, notFound, ok } from '../../../../../http/responses'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

/**
 * GET /api/projects/{id}/schedule
 * The Master Schedule as the Gantt draws it: phases in order with their items, baseline and actual
 * or forecast dates, variance in work days, state, float and critical path, the dependency links,
 * the approved baseline and any revision waiting for approval, and the holidays in range.
 * Query: asOf (default today in Asia/Jakarta). 404 when the project does not exist.
 */
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const parsedId = projectId.safeParse((await params).id)
  const parsed = scheduleQuery.safeParse(searchParamsObject(request.nextUrl.searchParams))
  if (!parsedId.success) return notFound('No project with this id.')
  if (!parsed.success) return invalidQuery(parsed.error)
  try {
    const timeline = await loadGanttTimeline(getDb(), parsedId.data, parsed.data)
    return timeline ? ok(timeline) : notFound('No project with this id.')
  } catch (error) {
    return internalError('GET /api/projects/{id}/schedule', 'The schedule could not be loaded. Try again.', error)
  }
}
