import { eq } from 'drizzle-orm'
import { z } from 'zod'
import type { Db } from '../../db/client'
import { tasks } from '../../db/schema'
import { changeStatus, statusBody, type StatusResult } from '../tasks/status'
import { boardOf, type Board } from './columns'

// Moving a card on the Kanban board, dragged or chosen from its Move to… menu (TaskBoard.jsx
// requestMove): a status change with the board's rules on top. The card must be on this project's
// board and the target column shown; the status rules (Pending needs a blocker, the Done rule, the
// WIP limit) are those of PATCH /api/tasks/{taskId}/status. The answer carries the board's columns
// again, so the screen redraws their counts and WIP states. The issue's log names the columns the
// card moved between ("…, moved on the board from To Do to In Progress"), and a move the WIP limit
// stops is logged as refused, as a refused Done is.

/** Body of PATCH /api/projects/{id}/board/cards/{taskId}: the column (status) the card goes to. */
export const moveBody = statusBody
  .omit({ status: true })
  .extend({ to: z.enum(['open', 'progress', 'pending', 'done'], { message: 'Use open, progress, pending or done.' }) })
  .strict()
export type MoveBody = z.infer<typeof moveBody>

export type MoveResult = Exclude<StatusResult, { kind: 'ok' }> | { kind: 'ok'; data: Extract<StatusResult, { kind: 'ok' }>['data'] & { columns: Board['columns'] } }

export async function moveCard(db: Db, projectId: string, taskId: string, body: MoveBody): Promise<MoveResult> {
  const [card] = await db.select({ id: tasks.id, projectId: tasks.projectId }).from(tasks).where(eq(tasks.id, taskId))
  if (!card || card.projectId !== projectId) return { kind: 'not_found' }
  const before = await boardOf(db, { id: projectId, code: '' })
  const target = before.columns.find(c => c.status === body.to)!
  if (target.hidden) return { kind: 'invalid', errors: { to: `${target.label} is hidden on the board; show it again under Columns & WIP first.` } }

  const [{ status: from }] = await db.select({ status: tasks.status }).from(tasks).where(eq(tasks.id, taskId))
  const source = before.columns.find(c => c.status === from)!
  const { to, ...rest } = body
  const moved = await changeStatus(db, taskId, { ...rest, status: to }, { board: { from: source.label, to: target.label } })
  if (moved.kind !== 'ok') return moved
  return { kind: 'ok', data: { ...moved.data, columns: (await boardOf(db, { id: projectId, code: '' })).columns } }
}
