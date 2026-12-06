import { and, eq } from 'drizzle-orm'
import type { Tx } from '../../db/client'
import { projectMembers, tasks, users } from '../../db/schema'

// Who may change an issue (src/lib/permissions.js, canEdit): everyone who works on issues, except a
// viewer, who changes nothing, and a vendor, who changes only the issues assigned to them. Until
// sign-in exists, the caller names the person by id.

export type EditableTask = Pick<typeof tasks.$inferSelect, 'id' | 'code' | 'projectId' | 'title' | 'description' | 'status' | 'assigneeId'>

export type TaskAccess = { kind: 'not_found' } | { kind: 'refused'; field: string; message: string } | { kind: 'ok'; task: EditableTask }

/** Locks the task for the change and checks that `actorId` may make it. `field`: the body field naming the person. */
export async function taskForEdit(tx: Tx, taskId: string, actorId: string, field = 'changedBy'): Promise<TaskAccess> {
  const [task] = await tx
    .select({ id: tasks.id, code: tasks.code, projectId: tasks.projectId, title: tasks.title, description: tasks.description, status: tasks.status, assigneeId: tasks.assigneeId })
    .from(tasks)
    .where(eq(tasks.id, taskId))
    .for('update')
  if (!task) return { kind: 'not_found' }

  const [person] = await tx
    .select({ globalRole: users.globalRole, projectRole: projectMembers.projectRole })
    .from(users)
    .leftJoin(projectMembers, and(eq(projectMembers.userId, users.id), eq(projectMembers.projectId, task.projectId)))
    .where(and(eq(users.id, actorId), eq(users.isActive, true)))
  if (!person) return { kind: 'refused', field, message: 'No active person with this id.' }
  if (person.globalRole === 'viewer' || person.projectRole === 'viewer') return { kind: 'refused', field, message: `A viewer cannot change ${task.code}.` }
  const vendor = person.globalRole === 'vendor' || person.projectRole === 'vendor'
  if (vendor && task.assigneeId !== actorId) return { kind: 'refused', field, message: `A vendor changes only the issues assigned to them; ${task.code} is not.` }
  return { kind: 'ok', task }
}
