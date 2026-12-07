// Backlog & Sprint (PRD Module 7): derived views over tasks and sprints. Front-end only.
import { workDaysIn } from './dailyProgress.js'

const byRank = (x, y) => (x.rank ?? Infinity) - (y.rank ?? Infinity) || x.id.localeCompare(y.id)

/** Projects that run sprints: Agile, or Hybrid, or any project that already has a sprint. */
export function sprintProjects(db) {
  return db.projects.filter(p => p.method !== 'Waterfall' || db.sprints.some(s => s.projectId === p.id))
}

/** A project's items for the backlog page: top-level issues only (sub-tasks travel with their parent). */
export function projectItems(db, projectId) {
  return db.tasks
    .filter(t => t.target?.type === 'project' && t.target.id === projectId && t.type !== 'subtask' && t.type !== 'epic')
    .sort(byRank)
}

/** Sum of story points; items without an estimate add nothing. */
export const pointsOf = items => items.reduce((s, t) => s + (t.points ?? 0), 0)

/**
 * The sprints of a project with their items, newest last: { sprint, items, points, done, unestimated }.
 * `backlog` holds the open items in no sprint (or in a sprint that no longer exists), in rank order.
 */
export function sprintBoard(db, projectId) {
  const items = projectItems(db, projectId)
  const sprints = db.sprints.filter(s => s.projectId === projectId).sort((x, y) => x.start.localeCompare(y.start))
  const ids = new Set(sprints.map(s => s.id))
  const rows = sprints.map(sprint => {
    const own = items.filter(t => t.sprint === sprint.id)
    return {
      sprint,
      items: own,
      points: sprint.state === 'closed' && own.length === 0 ? sprint.committed ?? 0 : pointsOf(own),
      done: sprint.state === 'closed' && own.length === 0 ? sprint.completed ?? 0 : pointsOf(own.filter(t => t.status === 'done')),
      unestimated: own.filter(t => t.points == null).length,
    }
  })
  const backlog = items.filter(t => (!t.sprint || !ids.has(t.sprint)) && t.status !== 'done')
  return {
    active: rows.find(r => r.sprint.state === 'active') ?? null,
    planned: rows.filter(r => r.sprint.state === 'planned'),
    closed: rows.filter(r => r.sprint.state === 'closed').reverse(),
    backlog,
    backlogPoints: pointsOf(backlog),
    unestimated: backlog.filter(t => t.points == null).length,
  }
}

/** Work days of a sprint on the company calendar, and how many are left from `today` (today included). */
export function sprintDays(sprint, today) {
  const days = workDaysIn(sprint.start, sprint.end)
  return { total: days.length, left: days.filter(d => d >= today).length }
}

const PRIORITY_RANK = { Urgent: 0, High: 1, Medium: 2, Low: 3 }

/** Backlog items ordered by priority, Urgent first; within one priority the current order stays. */
export const byPriority = items => [...items].sort((x, y) => (PRIORITY_RANK[x.priority] ?? 4) - (PRIORITY_RANK[y.priority] ?? 4))
