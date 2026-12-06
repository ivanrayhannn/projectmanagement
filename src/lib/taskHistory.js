// Activity history of an issue: who changed what, and when. Entries are { at, by, kind, text } with
// `at` as "YYYY-MM-DDTHH:MM" (the prototype's fixed today, the real clock time) and `kind` one of
// status, field, description, criteria, attachment, link, comment, work, refused.
import { TODAY, formatDate } from './dates.js'
import { describeTarget } from '../data/lookup.js'
import { memberById } from '../data/lookup.js'
import { TASK_STATUSES } from '../data/tasks.js'

export function stamp() {
  const now = new Date()
  return `${TODAY}T${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`
}

const statusLabel = id => TASK_STATUSES.find(s => s.id === id)?.label ?? id
const memberName = id => memberById[id]?.name ?? id
const targetLabel = target => {
  const d = describeTarget(target)
  return d ? `${d.code} ${d.label}` : target ? `${target.type} ${target.id}` : 'nothing'
}

// Fields compared by historyEntries, with how a value is shown.
const FIELDS = [
  ['title', 'Title', v => `“${v}”`],
  ['assignee', 'Assignee', memberName],
  ['priority', 'Priority', v => v],
  ['due', 'Due date', v => (v ? formatDate(v) : 'none')],
  ['estimate', 'Estimate', v => `${v} h`],
]

/** Entries for what changed between two versions of a task (status, fields, blocker, description). */
export function historyEntries(before, after, by) {
  const at = stamp()
  const entries = []
  if (before.status !== after.status) {
    const why = after.status === 'pending' && after.blocker ? ` (waiting for: ${after.blocker})` : ''
    entries.push({ at, by, kind: 'status', text: `Status ${statusLabel(before.status)} → ${statusLabel(after.status)}${why}` })
  } else if (after.status === 'pending' && before.blocker !== after.blocker && after.blocker) {
    entries.push({ at, by, kind: 'status', text: `Now waiting for: ${after.blocker}` })
  }
  for (const [key, label, show] of FIELDS) {
    if (after[key] !== undefined && before[key] !== after[key]) {
      entries.push({ at, by, kind: 'field', text: `${label} ${show(before[key])} → ${show(after[key])}` })
    }
  }
  if (after.target && targetLabel(before.target) !== targetLabel(after.target)) {
    entries.push({ at, by, kind: 'field', text: `Charged to ${targetLabel(before.target)} → ${targetLabel(after.target)}` })
  }
  if ((before.description ?? '') !== (after.description ?? '')) {
    entries.push({ at, by, kind: 'description', text: after.description ? (before.description ? 'Description edited' : 'Description added') : 'Description removed' })
  }
  return entries
}

/** Entries for a changed acceptance checklist: added, removed, met, not met again. */
export function criteriaEntries(before, after, by) {
  const at = stamp()
  const old = new Map(before.map(c => [c.id, c]))
  const now = new Map(after.map(c => [c.id, c]))
  const entries = []
  for (const c of after) {
    const was = old.get(c.id)
    if (!was) entries.push({ at, by, kind: 'criteria', text: `Criterion added: ${c.text}` })
    else if (was.done !== c.done) entries.push({ at, by, kind: 'criteria', text: `${c.done ? 'Criterion met' : 'Criterion not met again'}: ${c.text}` })
  }
  for (const c of before) if (!now.has(c.id)) entries.push({ at, by, kind: 'criteria', text: `Criterion removed: ${c.text}` })
  return entries
}

/** A task with entries appended to its history. */
export const withHistory = (task, entries) => (entries.length ? { ...task, history: [...(task.history ?? []), ...entries] } : task)

/** History grouped by day, newest day and newest entry first: [{ date, entries }]. */
export function historyByDay(history = []) {
  const sorted = history.map((h, i) => ({ ...h, i })).sort((a, b) => (a.at === b.at ? b.i - a.i : a.at < b.at ? 1 : -1))
  const days = []
  for (const entry of sorted) {
    const date = entry.at.slice(0, 10)
    if (days[days.length - 1]?.date !== date) days.push({ date, entries: [] })
    days[days.length - 1].entries.push(entry)
  }
  return days
}
