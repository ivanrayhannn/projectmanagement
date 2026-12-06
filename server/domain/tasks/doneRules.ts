import { and, eq, ne, or } from 'drizzle-orm'
import type { Db, Tx } from '../../db/client'
import { taskLinks, tasks } from '../../db/schema'
import { seenBy } from './access'

// When an issue may be set to Done (PRD rule 2, flow 2 step 5), the server side of
// src/lib/doneRules.js: no sub-task still open, and no open bug of Urgent priority (the critical
// level) linked to it either way. Otherwise the reasons are given, in the screen's words.

type Blocking = { id: string; code: string; title: string; status: string; projectId: string; assigneeId: string | null }
export type DoneBlocker = { kind: 'subtask' | 'bug'; task: Blocking }

const blocking = { id: tasks.id, code: tasks.code, title: tasks.title, status: tasks.status, projectId: tasks.projectId, assigneeId: tasks.assigneeId }

/** Blockers as `viewerId` may see them: an issue they may not see shows only its code (shared: false). */
export async function blockersShownTo(db: Db | Tx, viewerId: string, blockers: DoneBlocker[]) {
  const seen = await seenBy(db, viewerId, blockers.map(b => b.task))
  return blockers.map(({ kind, task: { projectId: _p, assigneeId: _a, ...task } }) => ({
    kind,
    task: seen.has(task.id) ? { ...task, shared: true as const } : { id: task.id, code: task.code, shared: false as const },
  }))
}

/** What keeps the issue from Done, sub-tasks first; empty when it may be Done. */
export async function doneBlockers(db: Db | Tx, taskId: string): Promise<DoneBlocker[]> {
  const subtasks = await db
    .select(blocking)
    .from(tasks)
    .where(and(eq(tasks.parentTaskId, taskId), ne(tasks.status, 'done')))
    .orderBy(tasks.code)
  // Linked either way; a bug that is also a sub-task is counted once, as a sub-task.
  const bugs = await db
    .selectDistinct(blocking)
    .from(taskLinks)
    .innerJoin(tasks, or(and(eq(taskLinks.sourceTaskId, taskId), eq(tasks.id, taskLinks.targetTaskId)), and(eq(taskLinks.targetTaskId, taskId), eq(tasks.id, taskLinks.sourceTaskId))))
    .where(and(eq(tasks.type, 'Bug'), eq(tasks.priority, 'Urgent'), ne(tasks.status, 'done')))
    .orderBy(tasks.code)
  const sub = new Set(subtasks.map(t => t.id))
  return [...subtasks.map(task => ({ kind: 'subtask' as const, task })), ...bugs.filter(b => !sub.has(b.id)).map(task => ({ kind: 'bug' as const, task }))]
}

/** One sentence: "2 sub-tasks are still open (TSK-3, TSK-4) and 1 Urgent bug is not fixed (TSK-9)". */
export function doneBlockedText(blockers: DoneBlocker[]) {
  const subtasks = blockers.filter(b => b.kind === 'subtask')
  const bugs = blockers.filter(b => b.kind === 'bug')
  const codes = (list: DoneBlocker[]) => list.map(b => b.task.code).join(', ')
  const parts = []
  if (subtasks.length) parts.push(`${subtasks.length} ${subtasks.length === 1 ? 'sub-task is' : 'sub-tasks are'} still open (${codes(subtasks)})`)
  if (bugs.length) parts.push(`${bugs.length} Urgent ${bugs.length === 1 ? 'bug is' : 'bugs are'} not fixed (${codes(bugs)})`)
  return parts.join(' and ')
}
