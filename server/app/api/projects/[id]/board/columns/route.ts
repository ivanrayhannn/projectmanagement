import { NextRequest } from 'next/server'
import { z } from 'zod'
import { getDb } from '../../../../../../db/client'
import { columnsBody, loadBoard, saveColumns } from '../../../../../../domain/board/columns'
import { projectId } from '../../../../../../domain/ids'
import { forbidden, internalError, invalidBody, invalidFields, invalidQuery, notFound, ok } from '../../../../../../http/responses'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

const NOT_FOUND = 'No project with this id.'
const viewer = z.object({ viewedBy: z.uuid({ message: 'Use the id of the person reading.' }) })

/**
 * GET /api/projects/{id}/board/columns?viewedBy={userId}
 * The board's columns in order: status, name, WIP limit, hidden or not, the cards each holds now and
 * where that stands against the limit. `saved` is false while the project shows the default board.
 * 403 for a person not on the project (an admin and Management read every board).
 */
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const id = projectId.safeParse((await params).id)
  if (!id.success) return notFound(NOT_FOUND)
  const query = viewer.safeParse({ viewedBy: request.nextUrl.searchParams.get('viewedBy') ?? undefined })
  if (!query.success) return invalidQuery(query.error)
  try {
    const result = await loadBoard(getDb(), id.data, query.data.viewedBy)
    if (result.kind === 'not_found') return notFound(NOT_FOUND)
    if (result.kind === 'refused') return forbidden(result.message)
    return ok({ data: result.data })
  } catch (error) {
    return internalError('GET /api/projects/{id}/board/columns', 'The board could not be loaded. Try again.', error)
  }
}

/**
 * PUT /api/projects/{id}/board/columns
 * Saves the whole setup, every status once and in board order: `{ changedBy, columns: [{ status,
 * label, wip, hidden }] }`. Only a PM of the project. 422 per field (`columns.{i}.label`,
 * `columns.{i}.wip`, `columns`) with the panel's messages. `result` is `unchanged` when nothing differs.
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
  const body = columnsBody.safeParse(json)
  if (!body.success) return invalidBody(body.error)

  try {
    const result = await saveColumns(getDb(), id.data, body.data)
    if (result.kind === 'not_found') return notFound(NOT_FOUND)
    if (result.kind === 'invalid') return invalidFields(result.errors)
    return ok({ data: result.data })
  } catch (error) {
    return internalError('PUT /api/projects/{id}/board/columns', 'The board columns could not be saved. Try again.', error)
  }
}
