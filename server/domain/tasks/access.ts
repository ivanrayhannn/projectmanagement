import { eq } from 'drizzle-orm'
import type { Db, Tx } from '../../db/client'
import { tasks } from '../../db/schema'
import { editRefusal, NO_PERSON, seeRefusal, standing, standings } from '../access/policy'

// Access to one issue under the role rules of server/domain/access/policy.ts: a change locks the
// issue and checks that the person may make it; a read checks that the person may see it.

export type EditableTask = Pick<typeof tasks.$inferSelect, 'id' | 'code' | 'projectId' | 'title' | 'description' | 'status' | 'assigneeId'>

export type TaskAccess = { kind: 'not_found' } | { kind: 'refused'; field: string; message: string } | { kind: 'ok'; task: EditableTask }

const editable = { id: tasks.id, code: tasks.code, projectId: tasks.projectId, title: tasks.title, description: tasks.description, status: tasks.status, assigneeId: tasks.assigneeId }

/** Locks the task for the change and checks that `actorId` may make it. `field`: the body field naming the person. */
export async function taskForEdit(tx: Tx, taskId: string, actorId: string, field = 'changedBy'): Promise<TaskAccess> {
  const [task] = await tx.select(editable).from(tasks).where(eq(tasks.id, taskId)).for('update')
  if (!task) return { kind: 'not_found' }
  const person = await standing(tx, task.projectId, actorId)
  const refusal = person ? editRefusal(person, task) : NO_PERSON
  return refusal ? { kind: 'refused', field, message: refusal } : { kind: 'ok', task }
}

/** Checks that `viewerId` may see the task, for the issue's read endpoints. */
export async function taskForRead(db: Db | Tx, taskId: string, viewerId: string): Promise<TaskAccess> {
  const [task] = await db.select(editable).from(tasks).where(eq(tasks.id, taskId))
  if (!task) return { kind: 'not_found' }
  const person = await standing(db, task.projectId, viewerId)
  const refusal = person ? seeRefusal(person, task) : NO_PERSON
  return refusal ? { kind: 'refused', field: 'viewedBy', message: refusal } : { kind: 'ok', task }
}

type Other = { id: string; projectId: string; assigneeId: string | null; code: string }

/** Of other issues (linked ones, blockers), the ids the person may see; issues of any project. */
export async function seenBy(db: Db | Tx, viewerId: string, issues: Other[]): Promise<Set<string>> {
  const seen = new Set<string>()
  for (const projectId of new Set(issues.map(i => i.projectId))) {
    const person = (await standings(db, projectId, [viewerId])).get(viewerId)
    if (!person) continue
    for (const issue of issues) if (issue.projectId === projectId && !seeRefusal(person, issue)) seen.add(issue.id)
  }
  return seen
}
