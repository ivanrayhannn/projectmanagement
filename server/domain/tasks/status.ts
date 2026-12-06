import { and, count, eq } from 'drizzle-orm'
import { z } from 'zod'
import type { Db, Tx } from '../../db/client'
import { kanbanColumns, projects, tasks } from '../../db/schema'
import { managesProject, standing } from '../access/policy'
import { logActivity } from '../activity/log'
import { rollUpProject } from '../progress/rollup'
import { taskForEdit } from './access'
import { blockersShownTo, doneBlockedText, doneBlockers } from './doneRules'

// Moving an issue to another status (src/store/actions.js updateTask), with the Done rule. A pending
// issue says what it waits for; leaving pending clears it. Done sets closed_at, leaving Done clears
// it, and the project's progress is rolled up again (rule 1). A refused Done is recorded too: who
// tried, and why it was stopped.
//
// WIP limits (PRD Modul 6, flow 2): a card is not moved into a board column that already holds as
// many cards as its limit. A PM of the project may go over it on purpose (overWip), and the log says
// so. The project row is locked while the column is counted, so two moves cannot both take the last
// place.

export const STATUS_LABELS = { open: 'Open', progress: 'On Progress', pending: 'Pending', done: 'Done' } as const
type Status = keyof typeof STATUS_LABELS

export const BLOCKER_MAX = 200

/** Body of PATCH /api/tasks/{taskId}/status. */
export const statusBody = z
  .object({
    changedBy: z.uuid({ message: 'Use the id of the person changing the issue.' }),
    status: z.enum(['open', 'progress', 'pending', 'done'], { message: 'Use open, progress, pending or done.' }),
    blocker: z.string().trim().max(BLOCKER_MAX, { message: `Keep it to ${BLOCKER_MAX} characters.` }).optional(),
    // Go over the target column's WIP limit; a PM of the project only.
    overWip: z.boolean({ message: 'Use true or false.' }).optional(),
  })
  .strict()
export type StatusBody = z.infer<typeof statusBody>

export type StatusResult =
  | { kind: 'not_found' }
  | { kind: 'invalid'; errors: Record<string, string> }
  | { kind: 'done_blocked'; message: string; blockers: Awaited<ReturnType<typeof blockersShownTo>> }
  | { kind: 'wip_full'; message: string; column: WipColumn }
  | { kind: 'ok'; data: { result: 'saved' | 'unchanged'; task: { id: string; code: string; status: Status; blocker: string | null; closedAt: string | null } } }

export type WipColumn = { status: Status; label: string; wip: number; cards: number }

/** The target column when it is at or over its WIP limit, with the project locked; null otherwise. */
async function fullColumn(tx: Tx, projectId: string, status: Status): Promise<WipColumn | null> {
  const [column] = await tx
    .select({ label: kanbanColumns.label, wip: kanbanColumns.wipLimit })
    .from(kanbanColumns)
    .where(and(eq(kanbanColumns.projectId, projectId), eq(kanbanColumns.status, status)))
  if (column?.wip == null) return null
  await tx.select({ id: projects.id }).from(projects).where(eq(projects.id, projectId)).for('update')
  const [{ cards }] = await tx.select({ cards: count() }).from(tasks).where(and(eq(tasks.projectId, projectId), eq(tasks.status, status)))
  return cards >= column.wip ? { status, label: column.label, wip: column.wip, cards } : null
}

/** Where a change came from: a card moved on the Kanban board, between columns with these names. */
export type StatusVia = { board?: { from: string; to: string } }

export async function changeStatus(db: Db, taskId: string, body: StatusBody, via: StatusVia = {}): Promise<StatusResult> {
  return db.transaction(async (tx): Promise<StatusResult> => {
    const access = await taskForEdit(tx, taskId, body.changedBy)
    if (access.kind === 'not_found') return access
    if (access.kind === 'refused') return { kind: 'invalid', errors: { [access.field]: access.message } }
    const [task] = await tx.select().from(tasks).where(eq(tasks.id, access.task.id))

    const blocker = body.status === 'pending' ? body.blocker || null : null
    if (body.status === 'pending' && !blocker) return { kind: 'invalid', errors: { blocker: 'Say what the issue is waiting for.' } }
    const answer = (result: 'saved' | 'unchanged', row: typeof task) => ({
      kind: 'ok' as const,
      data: { result, task: { id: row.id, code: row.code, status: row.status, blocker: row.blocker, closedAt: row.closedAt?.toISOString() ?? null } },
    })
    if (task.status === body.status && task.blocker === blocker) return answer('unchanged', task)

    if (body.status === 'done' && task.status !== 'done') {
      const blockers = await doneBlockers(tx, task.id)
      if (blockers.length) {
        const reason = doneBlockedText(blockers)
        // Written even though the change is refused: the log keeps who tried and why it stopped.
        await logActivity(tx, [
          { projectId: task.projectId, entityType: 'task', entityId: task.id, action: 'refused', summary: `Done refused: ${reason}`, actorId: body.changedBy, before: { status: task.status }, after: { status: 'done', blockers: blockers.map(b => b.task.code) } },
        ])
        return { kind: 'done_blocked', message: `${task.code} cannot be Done yet: ${reason}.`, blockers: await blockersShownTo(tx, body.changedBy, blockers) }
      }
    }

    let overNote = ''
    if (task.status !== body.status) {
      const full = await fullColumn(tx, task.projectId, body.status)
      const where = full && `${full.label} is ${full.cards > full.wip ? 'over' : 'at'} its WIP limit (${full.cards} of ${full.wip})`
      if (full && !body.overWip) {
        // Logged like a refused Done: who tried to move the card, and the limit that stopped it.
        await logActivity(tx, [
          {
            projectId: task.projectId, entityType: 'task', entityId: task.id, action: 'refused',
            summary: `${via.board ? 'Move' : 'Status change'} refused: ${where}`,
            actorId: body.changedBy, before: { status: task.status }, after: { status: body.status, wip: { limit: full.wip, cards: full.cards }, ...(via.board ? { board: via.board } : {}) },
          },
        ])
        return { kind: 'wip_full', message: `${where}. Finish a card there first, or ask a PM to go over the limit.`, column: full }
      }
      if (full) {
        const person = await standing(tx, task.projectId, body.changedBy)
        if (!person || !managesProject(person)) return { kind: 'invalid', errors: { overWip: 'Only a PM of the project can go over a WIP limit.' } }
        overNote = `; over the WIP limit of ${full.label}: ${full.cards + 1} of ${full.wip}`
      }
    }

    const now = new Date()
    const closedAt = body.status === 'done' ? (task.closedAt ?? now) : null
    const [saved] = await tx.update(tasks).set({ status: body.status, blocker, closedAt, updatedAt: now }).where(eq(tasks.id, task.id)).returning()
    const why = body.status === 'pending' ? ` (waiting for: ${blocker})` : ''
    const moved = via.board && task.status !== body.status ? `, moved on the board from ${via.board.from} to ${via.board.to}` : ''
    const summary = task.status !== body.status ? `Status ${STATUS_LABELS[task.status]} → ${STATUS_LABELS[body.status]}${why}${moved}${overNote}` : `Now waiting for: ${blocker}`
    await logActivity(tx, [
      {
        projectId: task.projectId, entityType: 'task', entityId: task.id, action: 'status', summary, actorId: body.changedBy,
        before: { status: task.status, blocker: task.blocker },
        after: { status: body.status, blocker, ...(moved ? { board: via.board } : {}), ...(overNote ? { overWip: true } : {}) },
      },
    ])
    if (task.functionId && (task.status === 'done') !== (body.status === 'done')) await rollUpProject(tx, task.projectId)
    return answer('saved', saved)
  })
}
