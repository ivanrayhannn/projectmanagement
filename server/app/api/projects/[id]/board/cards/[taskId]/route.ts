import { NextResponse } from 'next/server'
import { getDb } from '../../../../../../../db/client'
import { moveBody, moveCard } from '../../../../../../../domain/board/moves'
import { projectId, recordId } from '../../../../../../../domain/ids'
import { internalError, invalidBody, invalidFields, notFound, ok } from '../../../../../../../http/responses'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

const NOT_FOUND = 'No card with this id on the project’s board.'

/**
 * PATCH /api/projects/{id}/board/cards/{taskId}
 * Moves a card to another column: `{ changedBy, to, blocker?, overWip? }`. `to` is the column's
 * status; Pending needs `blocker`. 409 `wip_limit` when the column already holds as many cards as its
 * limit (a PM of the project may send `overWip: true` to go over it, which is logged); 409
 * `done_blocked` under the Done rule; 422 per field, or on `to` for a hidden column. The answer
 * carries the task and the board's columns with their new counts and WIP states.
 */
export async function PATCH(request: Request, { params }: { params: Promise<{ id: string; taskId: string }> }) {
  const raw = await params
  const project = projectId.safeParse(raw.id)
  const task = recordId.safeParse(raw.taskId)
  if (!project.success || !task.success) return notFound(NOT_FOUND)

  let json: unknown
  try {
    json = await request.json()
  } catch {
    return invalidBody()
  }
  const body = moveBody.safeParse(json)
  if (!body.success) return invalidBody(body.error)

  try {
    const result = await moveCard(getDb(), project.data, task.data, body.data)
    if (result.kind === 'not_found') return notFound(NOT_FOUND)
    if (result.kind === 'invalid') return invalidFields(result.errors)
    if (result.kind === 'done_blocked') return NextResponse.json({ error: { code: 'done_blocked', message: result.message, blockers: result.blockers } }, { status: 409 })
    if (result.kind === 'wip_full') return NextResponse.json({ error: { code: 'wip_limit', message: result.message, column: result.column } }, { status: 409 })
    return ok({ data: result.data })
  } catch (error) {
    return internalError('PATCH /api/projects/{id}/board/cards/{taskId}', 'The card could not be moved. Try again.', error)
  }
}
