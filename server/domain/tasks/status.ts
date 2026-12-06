import { eq } from 'drizzle-orm'
import { z } from 'zod'
import type { Db } from '../../db/client'
import { tasks } from '../../db/schema'
import { logActivity } from '../activity/log'
import { rollUpProject } from '../progress/rollup'
import { taskForEdit } from './access'
import { blockersShownTo, doneBlockedText, doneBlockers } from './doneRules'

// Moving an issue to another status (src/store/actions.js updateTask), with the Done rule. A pending
// issue says what it waits for; leaving pending clears it. Done sets closed_at, leaving Done clears
// it, and the project's progress is rolled up again (rule 1). A refused Done is recorded too: who
// tried, and why it was stopped.

export const STATUS_LABELS = { open: 'Open', progress: 'On Progress', pending: 'Pending', done: 'Done' } as const
type Status = keyof typeof STATUS_LABELS

export const BLOCKER_MAX = 200

/** Body of PATCH /api/tasks/{taskId}/status. */
export const statusBody = z
  .object({
    changedBy: z.uuid({ message: 'Use the id of the person changing the issue.' }),
    status: z.enum(['open', 'progress', 'pending', 'done'], { message: 'Use open, progress, pending or done.' }),
    blocker: z.string().trim().max(BLOCKER_MAX, { message: `Keep it to ${BLOCKER_MAX} characters.` }).optional(),
  })
  .strict()
export type StatusBody = z.infer<typeof statusBody>

export type StatusResult =
  | { kind: 'not_found' }
  | { kind: 'invalid'; errors: Record<string, string> }
  | { kind: 'done_blocked'; message: string; blockers: Awaited<ReturnType<typeof blockersShownTo>> }
  | { kind: 'ok'; data: { result: 'saved' | 'unchanged'; task: { id: string; code: string; status: Status; blocker: string | null; closedAt: string | null } } }

export async function changeStatus(db: Db, taskId: string, body: StatusBody): Promise<StatusResult> {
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

    const now = new Date()
    const closedAt = body.status === 'done' ? (task.closedAt ?? now) : null
    const [saved] = await tx.update(tasks).set({ status: body.status, blocker, closedAt, updatedAt: now }).where(eq(tasks.id, task.id)).returning()
    const why = body.status === 'pending' ? ` (waiting for: ${blocker})` : ''
    const summary = task.status !== body.status ? `Status ${STATUS_LABELS[task.status]} → ${STATUS_LABELS[body.status]}${why}` : `Now waiting for: ${blocker}`
    await logActivity(tx, [
      { projectId: task.projectId, entityType: 'task', entityId: task.id, action: 'status', summary, actorId: body.changedBy, before: { status: task.status, blocker: task.blocker }, after: { status: body.status, blocker } },
    ])
    if (task.functionId && (task.status === 'done') !== (body.status === 'done')) await rollUpProject(tx, task.projectId)
    return answer('saved', saved)
  })
}
