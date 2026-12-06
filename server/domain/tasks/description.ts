import { eq } from 'drizzle-orm'
import { z } from 'zod'
import type { Db } from '../../db/client'
import { tasks } from '../../db/schema'
import { logActivity } from '../activity/log'
import { taskForEdit } from './access'

// The description of an issue: rich text in the editor's Markdown subset (lines starting with "- "
// make a list), at most 5000 characters like the editor allows. An empty one removes it.

export const DESCRIPTION_MAX = 5000

/** Body of PUT /api/tasks/{taskId}/description. */
export const descriptionBody = z
  .object({
    changedBy: z.uuid({ message: 'Use the id of the person changing the issue.' }),
    description: z.string().max(DESCRIPTION_MAX, { message: `Keep the description to ${DESCRIPTION_MAX} characters.` }),
  })
  .strict()
export type DescriptionBody = z.infer<typeof descriptionBody>

export type DescriptionResult =
  | { kind: 'not_found' }
  | { kind: 'invalid'; errors: Record<string, string> }
  | { kind: 'ok'; data: { result: 'saved' | 'unchanged'; task: { id: string; code: string; description: string | null } } }

/** Saves the description and logs "Description added / edited / removed" (the activity timeline's words). */
export async function saveDescription(db: Db, taskId: string, body: DescriptionBody): Promise<DescriptionResult> {
  return db.transaction(async (tx): Promise<DescriptionResult> => {
    const access = await taskForEdit(tx, taskId, body.changedBy)
    if (access.kind === 'not_found') return access
    if (access.kind === 'refused') return { kind: 'invalid', errors: { [access.field]: access.message } }
    const { task } = access

    // Trailing blank lines and spaces carry nothing; an empty description is none.
    const next = body.description.replace(/\s+$/, '') || null
    const before = task.description
    if ((before ?? null) === next) return { kind: 'ok', data: { result: 'unchanged', task: { id: task.id, code: task.code, description: before } } }

    await tx.update(tasks).set({ description: next, updatedAt: new Date() }).where(eq(tasks.id, task.id))
    const summary = next ? (before ? 'Description edited' : 'Description added') : 'Description removed'
    await logActivity(tx, [
      { projectId: task.projectId, entityType: 'task', entityId: task.id, action: 'description', summary, actorId: body.changedBy, before: { description: before }, after: { description: next } },
    ])
    return { kind: 'ok', data: { result: 'saved', task: { id: task.id, code: task.code, description: next } } }
  })
}
