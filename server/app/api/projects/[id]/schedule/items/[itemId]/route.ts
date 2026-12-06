import { NextResponse } from 'next/server'
import { getDb } from '../../../../../../../db/client'
import { projectId } from '../../../../../../../domain/ids'
import { changeItemDates, itemDatesBody } from '../../../../../../../domain/schedule/itemDates'
import { conflict, internalError, invalidBody, invalidFields, notFound, ok } from '../../../../../../../http/responses'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

const NOT_FOUND = 'No schedule item with this id in the project.'

/**
 * PATCH /api/projects/{id}/schedule/items/{itemId}
 * New start and end for a Gantt bar (drag to move or resize). A draft schedule takes them at once
 * (200, `result: "applied"`). Once a baseline is approved they need a PM's approval: without a
 * `reason`, 409 `revision_required` with the change a request would send; with one, the change is
 * sent as a baseline change request (202, `result: "requested"`). 409 `revision_pending` while a
 * request waits, `item_finished` for a finished item; 422 per field when a rule is broken.
 */
export async function PATCH(request: Request, { params }: { params: Promise<{ id: string; itemId: string }> }) {
  const ids = await params
  const project = projectId.safeParse(ids.id)
  const item = projectId.safeParse(ids.itemId)
  if (!project.success || !item.success) return notFound(NOT_FOUND)

  let json: unknown
  try {
    json = await request.json()
  } catch {
    return invalidBody()
  }
  const body = itemDatesBody.safeParse(json)
  if (!body.success) return invalidBody(body.error)

  try {
    const result = await changeItemDates(getDb(), project.data, item.data, body.data)
    switch (result.kind) {
      case 'not_found':
        return notFound(NOT_FOUND)
      case 'invalid':
        return invalidFields(result.errors)
      case 'conflict':
        return conflict(result.code, result.message)
      case 'revision_required':
        return NextResponse.json(
          {
            error: {
              code: 'revision_required',
              message: `The schedule is on baseline v${result.baseline}: send the new dates with a reason, for a PM to approve.`,
              baseline: result.baseline,
              change: result.change,
            },
          },
          { status: 409 },
        )
      case 'requested':
        return NextResponse.json({ data: { result: 'requested', revision: result.revision } }, { status: 202, headers: { 'Cache-Control': 'no-store' } })
      case 'applied':
        return ok({ data: { result: 'applied', item: result.item, critical: result.critical } })
      case 'unchanged':
        return ok({ data: { result: 'unchanged', item: result.item } })
    }
  } catch (error) {
    return internalError('PATCH /api/projects/{id}/schedule/items/{itemId}', 'The new dates could not be saved. Nothing was changed. Try again.', error)
  }
}
