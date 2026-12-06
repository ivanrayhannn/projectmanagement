import { NextRequest } from 'next/server'
import { z } from 'zod'
import { getDb } from '../../../../../../db/client'
import { loadPreference, preferenceBody, savePreference } from '../../../../../../domain/board/preferences'
import { projectId } from '../../../../../../domain/ids'
import { forbidden, internalError, invalidBody, invalidFields, invalidQuery, notFound, ok } from '../../../../../../http/responses'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

const NOT_FOUND = 'No project with this id.'
const viewer = z.object({ viewedBy: z.uuid({ message: 'Use the id of the person reading.' }) })

/**
 * GET /api/projects/{id}/board/preferences?viewedBy={userId}
 * The person's own view of the board: `{ swimlane, collapsed, saved }`; with nothing saved, no
 * swimlanes and nothing folded. 403 for a person who may not see the board.
 */
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const id = projectId.safeParse((await params).id)
  if (!id.success) return notFound(NOT_FOUND)
  const query = viewer.safeParse({ viewedBy: request.nextUrl.searchParams.get('viewedBy') ?? undefined })
  if (!query.success) return invalidQuery(query.error)
  try {
    const result = await loadPreference(getDb(), id.data, query.data.viewedBy)
    if (result.kind === 'not_found') return notFound(NOT_FOUND)
    if (result.kind === 'refused') return forbidden(result.message)
    return ok({ data: result.data })
  } catch (error) {
    return internalError('GET /api/projects/{id}/board/preferences', 'The board view could not be loaded. Try again.', error)
  }
}

/**
 * PUT /api/projects/{id}/board/preferences
 * Saves the person's own view: `{ changedBy, swimlane, collapsed? }`, `collapsed` being the lanes
 * folded under that grouping (`none` for Unassigned or No module). 422 on `changedBy` for a person
 * who may not see the board.
 */
export async function PUT(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const id = projectId.safeParse((await params).id)
  if (!id.success) return notFound(NOT_FOUND)

  let json: unknown
  try {
    json = await request.json()
  } catch {
    return invalidBody()
  }
  const body = preferenceBody.safeParse(json)
  if (!body.success) return invalidBody(body.error)

  try {
    const result = await savePreference(getDb(), id.data, body.data)
    if (result.kind === 'not_found') return notFound(NOT_FOUND)
    if (result.kind === 'invalid') return invalidFields(result.errors)
    return ok({ data: result.data })
  } catch (error) {
    return internalError('PUT /api/projects/{id}/board/preferences', 'The board view could not be saved. Try again.', error)
  }
}
