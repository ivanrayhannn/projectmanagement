// Kanban board columns (mock). Each column shows one task status; the board owner can rename it,
// reorder it, hide it and set a WIP limit (work in progress: the most cards it should hold; null for
// none). Statuses come from the task workflow, so a column cannot be added without a status.
import { TASK_STATUSES } from './tasks.js'

export const WIP_MAX = 99
export const COLUMN_LABEL_MAX = 24

const SAMPLE_WIP = { progress: 6, pending: 3 }

export const BOARD_COLUMNS = TASK_STATUSES.map(s => ({ status: s.id, label: s.label, wip: SAMPLE_WIP[s.id] ?? null, hidden: false }))

/** Columns in board order, with the status tone; statuses missing from a saved setup are added at the end. */
export function boardColumns(saved) {
  const known = (saved ?? []).filter(c => TASK_STATUSES.some(s => s.id === c.status))
  const missing = TASK_STATUSES.filter(s => !known.some(c => c.status === s.id)).map(s => ({ status: s.id, label: s.label, wip: null, hidden: false }))
  return [...known, ...missing].map(c => ({ ...c, tone: TASK_STATUSES.find(s => s.id === c.status).tone }))
}

/** Problems with a column setup, by status and field: { [status]: { label?, wip? }, form? }. Empty when it can be saved. */
export function columnErrors(columns) {
  const errors = {}
  const set = (status, field, text) => {
    errors[status] = { ...errors[status], [field]: text }
  }
  const seen = new Map()
  for (const c of columns) {
    const label = c.label.trim()
    if (!label) set(c.status, 'label', 'Give the column a name.')
    else if (label.length > COLUMN_LABEL_MAX) set(c.status, 'label', `Keep it to ${COLUMN_LABEL_MAX} characters.`)
    else if (seen.has(label.toLowerCase())) set(c.status, 'label', `“${seen.get(label.toLowerCase())}” already has this name.`)
    else seen.set(label.toLowerCase(), label)
    if (c.wip !== null && c.wip !== '' && !(Number.isInteger(Number(c.wip)) && Number(c.wip) >= 1 && Number(c.wip) <= WIP_MAX)) {
      set(c.status, 'wip', `A whole number from 1 to ${WIP_MAX}, or empty for no limit.`)
    }
  }
  if (columns.every(c => c.hidden)) errors.form = 'Keep at least one column on the board.'
  return errors
}

/** Where a column stands against its WIP limit: 'none' (no limit), 'under', 'at' or 'over'. */
export function wipState(count, wip) {
  if (wip == null) return 'none'
  return count > wip ? 'over' : count === wip ? 'at' : 'under'
}

// Swimlanes: rows that split the board by assignee, module or priority (PRD Module 6).
export const SWIMLANES = [
  { value: 'none', label: 'None' },
  { value: 'assignee', label: 'Assignee' },
  { value: 'module', label: 'Module' },
  { value: 'priority', label: 'Priority' },
]
const PRIORITY_ORDER = ['Urgent', 'High', 'Medium', 'Low']
export const NO_MODULE = 'none'

/** The lane a task sits in: its assignee, its priority, or the module of its function (NO_MODULE if none). */
export function laneOf(by, task, db) {
  if (by === 'assignee') return task.assignee
  if (by === 'priority') return task.priority
  const fn = task.functionId ? db.functions.find(f => f.id === task.functionId) : null
  return fn?.moduleId ?? NO_MODULE
}

/**
 * Lanes for the given tasks, in a stable order: team order for people, Urgent to Low for priority,
 * project then module order for modules ("No module" last). Only lanes that hold a card are listed.
 * Each lane: { id, label, detail }.
 */
export function lanesFor(by, tasks, db, team) {
  const used = new Set(tasks.map(t => laneOf(by, t, db)))
  if (by === 'assignee') {
    return team.filter(m => used.has(m.id)).map(m => ({ id: m.id, label: m.name, detail: m.role }))
  }
  if (by === 'priority') {
    return PRIORITY_ORDER.filter(p => used.has(p)).map(p => ({ id: p, label: p, detail: null }))
  }
  const modules = db.modules
    .filter(m => used.has(m.id))
    .map(m => ({ module: m, project: db.projects.find(p => p.id === m.projectId) }))
    .sort((a, b) => (a.project?.code ?? '').localeCompare(b.project?.code ?? '') || a.module.order - b.module.order)
    .map(({ module, project }) => ({ id: module.id, label: module.name, detail: project ? `${project.code} · ${project.name}` : null }))
  return used.has(NO_MODULE) ? [...modules, { id: NO_MODULE, label: 'No module', detail: 'Maintenance work and tasks not linked to a function' }] : modules
}
