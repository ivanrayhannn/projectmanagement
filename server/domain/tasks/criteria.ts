import { and, asc, eq, max } from 'drizzle-orm'
import { z } from 'zod'
import type { Db, Tx } from '../../db/client'
import { taskAcceptanceCriteria, tasks, users } from '../../db/schema'
import { logActivity } from '../activity/log'
import { taskForEdit, type EditableTask } from './access'

// Acceptance criteria of an issue as a checklist (src/components/records/AcceptanceChecklist.jsx):
// a criterion is one line of up to 200 characters, unique on its issue ignoring case; it is ticked
// once the work meets it. Each change is one call, so two people ticking different criteria never
// undo each other, and each is logged with the activity timeline's words.

export const CRITERION_MAX = 200
export const CRITERIA_MAX = 100

// One line: spaces and line breaks inside collapse to a single space.
const criterionText = z
  .string()
  .transform(s => s.trim().replace(/\s+/g, ' '))
  .pipe(z.string().min(1, { message: 'Write the criterion first.' }).max(CRITERION_MAX, { message: `Keep a criterion to ${CRITERION_MAX} characters.` }))

const actor = z.uuid({ message: 'Use the id of the person changing the issue.' })

/** Body of POST /api/tasks/{taskId}/criteria. */
export const addCriterionBody = z.object({ changedBy: actor, text: criterionText }).strict()
/** Body of PATCH /api/tasks/{taskId}/criteria/{criterionId}: tick or untick, and/or reword. */
export const updateCriterionBody = z
  .object({ changedBy: actor, met: z.boolean().optional(), text: criterionText.optional() })
  .strict()
  .refine(b => b.met !== undefined || b.text !== undefined, { message: 'Send met or text.' })
/** Query of DELETE /api/tasks/{taskId}/criteria/{criterionId}. */
export const removeCriterionQuery = z.object({ changedBy: actor }).strict()

export type Criterion = { id: string; text: string; met: boolean; metBy: { id: string; name: string } | null; metAt: string | null }
export type Checklist = { task: { id: string; code: string }; met: number; total: number; items: Criterion[] }

type Errors = Record<string, string>
export type ChecklistResult = { kind: 'not_found' } | { kind: 'invalid'; errors: Errors } | { kind: 'ok'; data: Checklist }

async function checklist(db: Db | Tx, task: { id: string; code: string }): Promise<Checklist> {
  const rows = await db
    .select({ c: taskAcceptanceCriteria, by: { id: users.id, name: users.name } })
    .from(taskAcceptanceCriteria)
    .leftJoin(users, eq(users.id, taskAcceptanceCriteria.metBy))
    .where(eq(taskAcceptanceCriteria.taskId, task.id))
    .orderBy(asc(taskAcceptanceCriteria.orderIndex), asc(taskAcceptanceCriteria.createdAt))
  const items = rows.map(({ c, by }) => ({ id: c.id, text: c.text, met: c.isMet, metBy: by?.id ? by : null, metAt: c.metAt?.toISOString() ?? null }))
  return { task: { id: task.id, code: task.code }, met: items.filter(i => i.met).length, total: items.length, items }
}

/** The issue's checklist in order, or not_found. */
export async function loadChecklist(db: Db, taskId: string): Promise<ChecklistResult> {
  const [task] = await db.select({ id: tasks.id, code: tasks.code }).from(tasks).where(eq(tasks.id, taskId))
  return task ? { kind: 'ok', data: await checklist(db, task) } : { kind: 'not_found' }
}

const sameText = (a: string, b: string) => a.toLowerCase() === b.toLowerCase()

// Runs a checklist change for a person allowed to edit the issue, then answers the whole list.
function change(db: Db, taskId: string, changedBy: string, run: (tx: Tx, task: EditableTask) => Promise<{ kind: 'not_found' } | { kind: 'invalid'; errors: Errors } | null>) {
  return db.transaction(async (tx): Promise<ChecklistResult> => {
    const access = await taskForEdit(tx, taskId, changedBy)
    if (access.kind === 'not_found') return access
    if (access.kind === 'refused') return { kind: 'invalid', errors: { [access.field]: access.message } }
    const stop = await run(tx, access.task)
    return stop ?? { kind: 'ok', data: await checklist(tx, access.task) }
  })
}

const entry = (task: EditableTask, actorId: string, summary: string, before: unknown, after: unknown) => ({
  projectId: task.projectId, entityType: 'task' as const, entityId: task.id, action: 'criteria', summary, actorId, before, after,
})

/** Adds a criterion at the end of the list, not met. */
export function addCriterion(db: Db, taskId: string, body: z.infer<typeof addCriterionBody>) {
  return change(db, taskId, body.changedBy, async (tx, task) => {
    const existing = await tx.select({ text: taskAcceptanceCriteria.text }).from(taskAcceptanceCriteria).where(eq(taskAcceptanceCriteria.taskId, task.id))
    if (existing.some(c => sameText(c.text, body.text))) return { kind: 'invalid', errors: { text: 'This criterion is already on the list.' } }
    if (existing.length >= CRITERIA_MAX) return { kind: 'invalid', errors: { text: `An issue holds at most ${CRITERIA_MAX} criteria.` } }
    const [{ last }] = await tx.select({ last: max(taskAcceptanceCriteria.orderIndex) }).from(taskAcceptanceCriteria).where(eq(taskAcceptanceCriteria.taskId, task.id))
    const [added] = await tx.insert(taskAcceptanceCriteria).values({ taskId: task.id, text: body.text, orderIndex: last === null ? 0 : last + 1 }).returning({ id: taskAcceptanceCriteria.id })
    await logActivity(tx, [entry(task, body.changedBy, `Criterion added: ${body.text}`, null, { id: added.id, text: body.text })])
    return null
  })
}

/** Ticks or unticks a criterion (recording who met it and when) and/or rewords it. */
export function updateCriterion(db: Db, taskId: string, criterionId: string, body: z.infer<typeof updateCriterionBody>) {
  return change(db, taskId, body.changedBy, async (tx, task) => {
    const list = await tx.select().from(taskAcceptanceCriteria).where(eq(taskAcceptanceCriteria.taskId, task.id))
    const item = list.find(c => c.id === criterionId)
    if (!item) return { kind: 'not_found' }
    const text = body.text ?? item.text
    if (body.text !== undefined && list.some(c => c.id !== item.id && sameText(c.text, body.text!))) {
      return { kind: 'invalid', errors: { text: 'This criterion is already on the list.' } }
    }
    const met = body.met ?? item.isMet
    if (text === item.text && met === item.isMet) return null

    const now = new Date()
    await tx
      .update(taskAcceptanceCriteria)
      .set({ text, isMet: met, ...(met !== item.isMet ? { metBy: met ? body.changedBy : null, metAt: met ? now : null } : {}), updatedAt: now })
      .where(eq(taskAcceptanceCriteria.id, item.id))
    const entries = []
    if (text !== item.text) entries.push(entry(task, body.changedBy, `Criterion reworded: ${item.text} → ${text}`, { text: item.text }, { text }))
    if (met !== item.isMet) entries.push(entry(task, body.changedBy, `${met ? 'Criterion met' : 'Criterion not met again'}: ${text}`, { met: item.isMet }, { met }))
    await logActivity(tx, entries)
    return null
  })
}

/** Removes a criterion that no longer applies. */
export function removeCriterion(db: Db, taskId: string, criterionId: string, changedBy: string) {
  return change(db, taskId, changedBy, async (tx, task) => {
    const [item] = await tx
      .delete(taskAcceptanceCriteria)
      .where(and(eq(taskAcceptanceCriteria.id, criterionId), eq(taskAcceptanceCriteria.taskId, task.id)))
      .returning({ text: taskAcceptanceCriteria.text, met: taskAcceptanceCriteria.isMet })
    if (!item) return { kind: 'not_found' }
    await logActivity(tx, [entry(task, changedBy, `Criterion removed: ${item.text}`, { id: criterionId, text: item.text, met: item.met }, null)])
    return null
  })
}
