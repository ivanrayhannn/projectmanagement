import { NextResponse } from 'next/server'
import { getDb } from '../../../../../db/client'
import { recordId } from '../../../../../domain/ids'
import { changeStatus, statusBody } from '../../../../../domain/tasks/status'
import { internalError, invalidBody, invalidFields, notFound, ok } from '../../../../../http/responses'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

/**
 * PATCH /api/tasks/{taskId}/status
 * Moves the issue to open, progress, pending (with `blocker`: what it waits for) or done. Done is
 * refused with 409 `done_blocked` while a sub-task is open or an Urgent bug linked to it is not
 * fixed; the answer lists them and the refusal is logged. 409 `wip_limit` when the target board
 * column is at its WIP limit, unless a PM of the project sends `overWip: true`. 422 per field otherwise.
 */
export async function PATCH(request: Request, { params }: { params: Promise<{ taskId: string }> }) {
  const id = recordId.safeParse((await params).taskId)
  if (!id.success) return notFound('No task with this id.')

  let json: unknown
  try {
    json = await request.json()
  } catch {
    return invalidBody()
  }
  const body = statusBody.safeParse(json)
  if (!body.success) return invalidBody(body.error)

  try {
    const result = await changeStatus(getDb(), id.data, body.data)
    if (result.kind === 'not_found') return notFound('No task with this id.')
    if (result.kind === 'invalid') return invalidFields(result.errors)
    if (result.kind === 'done_blocked') {
      return NextResponse.json({ error: { code: 'done_blocked', message: result.message, blockers: result.blockers } }, { status: 409 })
    }
    if (result.kind === 'wip_full') return NextResponse.json({ error: { code: 'wip_limit', message: result.message, column: result.column } }, { status: 409 })
    return ok({ data: result.data })
  } catch (error) {
    return internalError('PATCH /api/tasks/{taskId}/status', 'The status could not be saved. Try again.', error)
  }
}
