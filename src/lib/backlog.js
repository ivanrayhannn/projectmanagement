// Backlog & Sprint (PRD Module 7): derived views over tasks and sprints. Front-end only.
import { addDays, formatDate } from './dates.js'
import { nextWorkDay, workDaysIn } from './dailyProgress.js'
import { loadBand } from './resources.js'

const byRank = (x, y) => (x.rank ?? Infinity) - (y.rank ?? Infinity) || x.id.localeCompare(y.id)

/** Projects that run sprints: Agile, or Hybrid, or any project that already has a sprint. */
export function sprintProjects(db) {
  return db.projects.filter(p => p.method !== 'Waterfall' || db.sprints.some(s => s.projectId === p.id))
}

/** Whether an issue is planned on its own: sub-tasks travel with their parent, epics hold stories. */
export const isPlanItem = t => t.type !== 'subtask' && t.type !== 'epic'

/** A project's items for the backlog page: top-level issues only. */
export function projectItems(db, projectId) {
  return db.tasks
    .filter(t => t.target?.type === 'project' && t.target.id === projectId && isPlanItem(t))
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
    // A closed sprint reads from what it recorded when it closed; its items may have moved on.
    const closed = sprint.state === 'closed'
    return {
      sprint,
      items: own,
      points: closed && sprint.committed != null ? sprint.committed : pointsOf(own),
      done: closed && sprint.completed != null ? sprint.completed : pointsOf(own.filter(t => t.status === 'done')),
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

// ---------- Add, edit and delete an item ----------
export const ITEM_TYPES = ['story', 'task', 'bug']
export const TITLE_MAX = 120
export const DESCRIPTION_MAX = 2000
export const ESTIMATE_MAX = 200
const PRIORITIES = ['Urgent', 'High', 'Medium', 'Low']
const isDate = v => /^\d{4}-\d{2}-\d{2}$/.test(v ?? '') && !Number.isNaN(Date.parse(v))

/** Sprints an item can join: the project's active and planned sprints, in date order. */
export const openSprints = (db, projectId) =>
  db.sprints.filter(s => s.projectId === projectId && s.state !== 'closed').sort((x, y) => x.start.localeCompare(y.start))

/**
 * What is wrong with an item draft, by field: { title, type, priority, points, estimate, due,
 * assignee, sprint }. Points '' means not estimated; a sprint '' means the backlog. `before` is the
 * item as saved, when editing.
 */
export function itemErrors(draft, { db, projectId, team, scale, before }) {
  const errors = {}
  const title = draft.title.trim()
  if (!title) errors.title = 'Give the item a title.'
  else if (title.length > TITLE_MAX) errors.title = `At most ${TITLE_MAX} characters; now ${title.length}.`
  if (!ITEM_TYPES.includes(draft.type)) errors.type = 'Pick Story, Task or Bug.'
  if (!PRIORITIES.includes(draft.priority)) errors.priority = 'Pick a priority.'
  if (draft.points !== '' && !scale.includes(Number(draft.points))) errors.points = `Use the scale: ${scale.join(', ')}.`
  const estimate = Number(draft.estimate)
  if (draft.estimate === '' || Number.isNaN(estimate)) errors.estimate = 'Enter the hours it takes.'
  else if (estimate < 0.5 || estimate > ESTIMATE_MAX) errors.estimate = `Between 0.5 and ${ESTIMATE_MAX} hours.`
  else if (Math.round(estimate * 2) !== estimate * 2) errors.estimate = 'Use steps of half an hour.'
  if (!isDate(draft.due)) errors.due = 'Pick a due date.'
  // An item already in a sprint with a later date keeps it until its sprint or date is changed.
  else if (draft.sprint && !(before && before.sprint === draft.sprint && before.due === draft.due)) {
    const sprint = db.sprints.find(s => s.id === draft.sprint)
    if (sprint && draft.due > sprint.end) errors.due = `${sprint.name} ends ${formatDate(sprint.end)}; an item in it is due by then.`
  }
  if (!team.some(m => m.id === draft.assignee)) errors.assignee = 'Pick who works on it.'
  if (draft.sprint && !openSprints(db, projectId).some(s => s.id === draft.sprint)) errors.sprint = 'That sprint is closed; pick another or the backlog.'
  if (draft.description.trim().length > DESCRIPTION_MAX) errors.description = `At most ${DESCRIPTION_MAX} characters; now ${draft.description.trim().length}.`
  return errors
}

/**
 * Why an item cannot be deleted: work logged or reported on it, sub-tasks under it, or a resource
 * assignment that names it. Such an item keeps its history; it can be closed instead.
 */
export function deleteBlockers(db, task) {
  const count = (n, one, many) => (n ? `${n} ${n === 1 ? one : many}` : null)
  return [
    count(db.worklogs.filter(w => w.taskId === task.id).length, 'timesheet entry', 'timesheet entries'),
    count(db.dailyEntries.filter(e => e.taskId === task.id).length, 'daily progress entry', 'daily progress entries'),
    count(db.tasks.filter(t => t.parentId === task.id).length, 'sub-task', 'sub-tasks'),
    count(db.allocations.filter(a => a.target?.type === 'task' && a.target.id === task.id).length, 'resource assignment', 'resource assignments'),
  ].filter(Boolean)
}

// ---------- Sprint planning ----------
export const SPRINT_NAME_MAX = 40
export const SPRINT_GOAL_MAX = 200
export const SPRINT_MAX_DAYS = 20

/** Average points completed in the last three closed sprints of a project, or null. */
export function averageVelocity(db, projectId) {
  const closed = db.sprints.filter(s => s.projectId === projectId && s.state === 'closed').sort((x, y) => y.end.localeCompare(x.end)).slice(0, 3)
  if (!closed.length) return null
  const done = s => s.completed ?? pointsOf(db.tasks.filter(t => t.sprint === s.id && t.status === 'done'))
  return Math.round(closed.reduce((sum, s) => sum + done(s), 0) / closed.length)
}

/** A new sprint's defaults: the next number, from the first work day after the last sprint, two weeks long. */
export function newSprintDraft(db, projectId, today) {
  const own = db.sprints.filter(s => s.projectId === projectId)
  const last = [...own].sort((x, y) => y.end.localeCompare(x.end))[0]
  const numbers = own.map(s => Number(/(\d+)\s*$/.exec(s.name)?.[1] ?? 0))
  let start = last && last.end >= today ? nextWorkDay(last.end) : today
  // A sprint starts on a Monday when it can, so it lines up with the weekly load.
  while (new Date(start + 'T00:00:00Z').getUTCDay() !== 1) start = addDays(start, 1)
  return { name: `Sprint ${Math.max(0, ...numbers) + 1}`, goal: '', start, end: addDays(start, 11) }
}

const ISO = /^\d{4}-\d{2}-\d{2}$/

/** What is wrong with a sprint draft, by field: name, goal, start, end. `editingId` is the sprint changed. */
export function sprintErrors(draft, { db, projectId, editingId }) {
  const errors = {}
  const name = draft.name.trim()
  const others = db.sprints.filter(s => s.projectId === projectId && s.id !== editingId)
  if (!name) errors.name = 'Give the sprint a name.'
  else if (name.length > SPRINT_NAME_MAX) errors.name = `At most ${SPRINT_NAME_MAX} characters; now ${name.length}.`
  else if (others.some(s => s.name.trim().toLowerCase() === name.toLowerCase())) errors.name = `This project already has a ${name}.`
  const goal = draft.goal.trim()
  if (!goal) errors.goal = 'Say what the sprint should achieve; the team checks its work against it.'
  else if (goal.length > SPRINT_GOAL_MAX) errors.goal = `At most ${SPRINT_GOAL_MAX} characters; now ${goal.length}.`
  if (!ISO.test(draft.start)) errors.start = 'Pick the first day.'
  if (!ISO.test(draft.end)) errors.end = 'Pick the last day.'
  if (!errors.start && !errors.end) {
    const days = workDaysIn(draft.start, draft.end).length
    if (draft.end < draft.start) errors.end = 'The last day comes before the first.'
    else if (days === 0) errors.end = 'There is no work day between these dates.'
    else if (days > SPRINT_MAX_DAYS) errors.end = `At most ${SPRINT_MAX_DAYS} work days (four weeks); now ${days}.`
    const clash = others.find(s => s.start <= draft.end && draft.start <= s.end)
    if (clash && !errors.end) errors.start = `Overlaps ${clash.name}, ${formatDate(clash.start)} to ${formatDate(clash.end)}.`
  }
  return errors
}

/**
 * What a planned set of items adds up to: points, items not estimated, items due after the sprint,
 * and per assignee the hours planned against their capacity over the sprint's work days.
 */
export function planSummary(db, items, sprint) {
  const days = ISO.test(sprint.start) && ISO.test(sprint.end) && sprint.end >= sprint.start ? workDaysIn(sprint.start, sprint.end).length : 0
  const people = [...new Set(items.map(t => t.assignee))].map(id => {
    const own = items.filter(t => t.assignee === id)
    const hours = own.reduce((s, t) => s + (Number(t.estimate) || 0), 0)
    const perDay = db.manpower.find(m => m.id === id)?.hoursPerDay ?? 8
    const capacity = perDay * days
    const percent = capacity ? Math.round((hours / capacity) * 100) : null
    return { id, items: own.length, hours, capacity, percent, band: percent == null ? null : loadBand(percent) }
  }).sort((x, y) => (y.percent ?? 0) - (x.percent ?? 0))
  return {
    days,
    points: pointsOf(items),
    unestimated: items.filter(t => t.points == null).length,
    lateDue: ISO.test(sprint.end) ? items.filter(t => t.due > sprint.end).length : 0,
    people,
  }
}

// ---------- Burndown ----------

// A sprint move in an item's history: "Sprint {from} → {to}", with an optional note after the name.
const SPRINT_MOVE = /^Sprint (.+?) → (.+?)(?: \(.*\))?$/
const dayOf = at => at.slice(0, 10)

/** The sprint moves of an item, oldest first: [{ day, from, to }] (sprint names, or 'Backlog'). */
function sprintMoves(task) {
  return (task.history ?? [])
    .flatMap(h => {
      const match = h.kind === 'field' ? SPRINT_MOVE.exec(h.text) : null
      return match ? [{ day: dayOf(h.at), from: match[1], to: match[2] }] : []
    })
    .sort((x, y) => x.day.localeCompare(y.day))
}

/** Whether `task` was in the sprint named `name` at the end of `day`, read back from its history. */
function inSprintOn(task, sprint, day) {
  const moves = sprintMoves(task)
  const last = moves.filter(m => m.day <= day).pop()
  if (last) return last.to === sprint.name
  const first = moves[0]
  if (first) return first.from === sprint.name
  return task.sprint === sprint.id
}

/** The day an item became Done: its last move to Done in the history, else `doneAt`; null while open. */
function doneOn(task, today) {
  if (task.status !== 'done') return null
  const moved = (task.history ?? []).filter(h => h.kind === 'status' && / → Done$/.test(h.text)).pop()
  return moved ? dayOf(moved.at) : (task.doneAt ?? today)
}

/**
 * Burndown of a sprint in story points, one row per work day: the scope at the end of the day,
 * what was done by then, what is left, and the ideal line from the first day's scope down to 0
 * on the last day. Days after `today` have no actual numbers. Items without points are counted
 * in `unestimated` only. An item counts in the sprint on the days its history puts it there.
 */
export function burndown(db, sprint, today) {
  const days = workDaysIn(sprint.start, sprint.end)
  const items = db.tasks.filter(t => isPlanItem(t) && t.target?.type === 'project' && t.target.id === sprint.projectId)
  const rows = days.map(day => {
    if (day > today) return { day, future: true }
    const members = items.filter(t => inSprintOn(t, sprint, day))
    const scope = pointsOf(members)
    const done = pointsOf(members.filter(t => {
      const on = doneOn(t, today)
      return on != null && on <= day
    }))
    return { day, scope, done, remaining: scope - done }
  })
  const start = rows[0]?.future ? null : rows[0]?.scope ?? null
  const startScope = sprint.committed ?? start
  const last = days.length - 1
  rows.forEach((row, i) => {
    row.ideal = startScope == null ? null : last > 0 ? Math.round((startScope * (last - i)) / last * 10) / 10 : 0
  })
  const past = rows.filter(r => !r.future)
  return {
    rows,
    startScope,
    scopeChanged: past.some(r => r.scope !== past[0].scope),
    unestimated: items.filter(t => t.sprint === sprint.id && t.points == null).length,
    latest: past[past.length - 1] ?? null,
  }
}
