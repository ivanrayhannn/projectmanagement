// When an issue may be set to Done (PRD flow 2, step 5): no sub-task still open, and no open bug of
// Urgent priority (the critical level) under it or linked to it. Otherwise the reasons are shown.

const open = t => t.status !== 'done'

/** What keeps `task` from Done: [{ kind: 'subtask' | 'bug', task }], empty when it may be Done. */
export function doneBlockers(task, tasks) {
  const subtasks = tasks.filter(t => t.parentId === task.id && open(t))
  const linked = new Set((task.links ?? []).map(l => l.id))
  const bugs = tasks.filter(t =>
    t.type === 'bug' && t.priority === 'Urgent' && open(t) && t.parentId !== task.id &&
    (linked.has(t.id) || (t.links ?? []).some(l => l.id === task.id)))
  return [...subtasks.map(t => ({ kind: 'subtask', task: t })), ...bugs.map(t => ({ kind: 'bug', task: t }))]
}

/** One sentence for a toast: "2 sub-tasks are still open and 1 Urgent bug (TSK-214) is not fixed". */
export function doneBlockedText(blockers) {
  const subtasks = blockers.filter(b => b.kind === 'subtask')
  const bugs = blockers.filter(b => b.kind === 'bug')
  const ids = list => list.map(b => b.task.id).join(', ')
  const parts = []
  if (subtasks.length) parts.push(`${subtasks.length} ${subtasks.length === 1 ? 'sub-task is' : 'sub-tasks are'} still open (${ids(subtasks)})`)
  if (bugs.length) parts.push(`${bugs.length} Urgent ${bugs.length === 1 ? 'bug is' : 'bugs are'} not fixed (${ids(bugs)})`)
  return parts.join(' and ')
}
