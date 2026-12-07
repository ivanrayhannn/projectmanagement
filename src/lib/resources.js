// Manpower load (PRD Module 4): how much of each person's work days their allocations take, per
// day and per week, on the work calendar (weekends and days off do not count).
import { addDays, formatShort, weekStart } from './dates.js'
import { isWorkDay, workDaysIn } from './dailyProgress.js'

/** Heatmap bands of the PRD: under 80% green, 80 to 100% yellow, over 100% red. */
export const LOAD_BANDS = {
  free: { label: 'Under 80%', tone: 'positive', text: 'has room' },
  full: { label: '80 to 100%', tone: 'warning', text: 'fully booked' },
  over: { label: 'Over 100%', tone: 'danger', text: 'overloaded' },
}

export function loadBand(percent) {
  if (percent > 100) return 'over'
  if (percent >= 80) return 'full'
  return 'free'
}

/** Allocations of a person that run on a day. */
export const activeOn = (allocations, person, date) => allocations.filter(a => a.person === person && a.from <= date && date <= a.to)

/** A person's load on one day, in percent of their working day; null on a weekend or day off. */
export function dayLoad(allocations, person, date) {
  if (!isWorkDay(date)) return null
  return activeOn(allocations, person, date).reduce((s, a) => s + a.percent, 0)
}

/** Mondays of `count` weeks from the week of `from`. */
export function heatWeeks(from, count) {
  const first = weekStart(from)
  return Array.from({ length: count }, (_, i) => addDays(first, 7 * i))
}

/**
 * A person's load in the week starting `monday`: the average of their daily load over the week's
 * work days, the hours that makes and the hours they have. Null when the week has no work day.
 */
export function weekLoad(allocations, member, monday) {
  const days = workDaysIn(monday, addDays(monday, 4))
  if (!days.length) return null
  const daily = days.map(d => dayLoad(allocations, member.id, d))
  const percent = Math.round(daily.reduce((s, p) => s + p, 0) / days.length)
  const peak = Math.max(...daily)
  const capacity = days.length * member.hoursPerDay
  const hours = daily.reduce((s, p) => s + (p / 100) * member.hoursPerDay, 0)
  const items = allocations.filter(a => a.person === member.id && a.from <= days.at(-1) && a.to >= days[0])
  return { percent, peak, band: loadBand(percent), days: days.length, capacity, hours: Math.round(hours * 10) / 10, items }
}

/** Where an allocation stands on `today`. */
export function allocationState(allocation, today) {
  if (allocation.to < today) return 'ended'
  if (allocation.from > today) return 'upcoming'
  return 'active'
}

// ---------- Master manpower: adding, changing and deactivating a person ----------

export const NAME_MAX = 80
export const SKILLS_MAX = 12
export const SKILL_MAX = 30
export const INHOUSE_COMPANY = 'DX Team'

/** A person counts as active unless they were deactivated (older records have no `active`). */
export const isActive = person => person.active !== false

/** Skills typed as one comma separated line: trimmed, empty ones dropped, duplicates once. */
export function parseSkills(text) {
  const seen = new Set()
  return text.split(',').map(s => s.trim().replace(/\s+/g, ' ')).filter(s => {
    const key = s.toLowerCase()
    if (!s || seen.has(key)) return false
    seen.add(key)
    return true
  })
}

/**
 * What is wrong with a manpower draft { id?, name, role, type, company, skills (text), hoursPerDay
 * (text) }, by field. `manpower` is everyone already listed; a name may not repeat (case ignored).
 */
export function manpowerErrors(draft, manpower) {
  const errors = {}
  const name = draft.name.trim().replace(/\s+/g, ' ')
  if (!name) errors.name = 'Enter the name.'
  else if (name.length < 2) errors.name = 'At least 2 characters.'
  else if (name.length > NAME_MAX) errors.name = `At most ${NAME_MAX} characters; now ${name.length}.`
  else if (manpower.some(m => m.id !== draft.id && m.name.toLowerCase() === name.toLowerCase())) errors.name = 'Someone with this name is already listed.'

  if (!draft.role.trim()) errors.role = 'Enter the role, like Backend Developer.'
  if (draft.type !== 'inhouse' && draft.type !== 'vendor') errors.type = 'Choose in-house or vendor.'
  if (draft.type === 'vendor' && !draft.company.trim()) errors.company = 'Enter the vendor company.'

  const skills = parseSkills(draft.skills)
  const long = skills.find(s => s.length > SKILL_MAX)
  if (!skills.length) errors.skills = 'Enter at least one skill.'
  else if (skills.length > SKILLS_MAX) errors.skills = `At most ${SKILLS_MAX} skills; now ${skills.length}.`
  else if (long) errors.skills = `"${long.slice(0, 20)}…" is longer than ${SKILL_MAX} characters.`

  const hours = draft.hoursPerDay === '' ? NaN : Number(draft.hoursPerDay)
  if (draft.hoursPerDay === '') errors.hoursPerDay = 'Enter the hours per day.'
  else if (!Number.isFinite(hours) || hours < 1 || hours > 12) errors.hoursPerDay = 'From 1 to 12 hours.'
  else if (!Number.isInteger(hours * 2)) errors.hoursPerDay = 'Whole or half hours, like 7.5.'
  return errors
}

/** An id from a name that is not taken yet: "Rina Kusuma" becomes "rina-kusuma" (or "rina-kusuma-2"). */
export function manpowerId(name, manpower) {
  const base = name.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'person'
  let id = base
  for (let n = 2; manpower.some(m => m.id === id); n++) id = `${base}-${n}`
  return id
}

// ---------- Page filters ----------

/**
 * People who pass the Resources page filters { projectId, type, company, role } ('all' = any):
 * on a project (they have an assignment on it), in-house or vendor, of one company, with one role.
 * Inactive people are kept; the page decides where to show them.
 */
export function filterManpower(manpower, allocations, { projectId = 'all', type = 'all', company = 'all', role = 'all' }) {
  return manpower.filter(m =>
    (type === 'all' || m.type === type)
    && (company === 'all' || m.company === company)
    && (role === 'all' || m.role === role)
    && (projectId === 'all' || allocations.some(a => a.person === m.id && a.projectId === projectId)))
}

/** Companies of the listed people by type, each sorted by name: { inhouse: [], vendor: [] }. */
export function companiesByType(manpower) {
  const out = { inhouse: new Set(), vendor: new Set() }
  manpower.forEach(m => out[m.type]?.add(m.company))
  return Object.fromEntries(Object.entries(out).map(([type, set]) => [type, [...set].sort((x, y) => x.localeCompare(y))]))
}

// ---------- Assigning people to a function or task ----------

export const NOTE_MAX = 200
export const PEOPLE_MAX = 8

/**
 * What a person can be assigned to in a project: its functions that are not done (grouped by
 * module) and its open tasks. { functions: [{ module, items }], tasks: [] }
 */
export function assignableTargets(db, projectId) {
  const modules = db.modules.filter(m => m.projectId === projectId).sort((x, y) => (x.order ?? 0) - (y.order ?? 0))
  const fns = db.functions.filter(f => f.projectId === projectId && f.status !== 'done')
  return {
    functions: modules.map(m => ({ module: m, items: fns.filter(f => f.moduleId === m.id) })).filter(g => g.items.length),
    tasks: db.tasks.filter(t => t.target?.type === 'project' && t.target.id === projectId && t.status !== 'done'),
  }
}

/**
 * What is wrong with an assignment draft, by field: { projectId, targetType, targetId, from, to,
 * note, rows: [{ person, percent }] }. Row errors come as `row:<index>:person|percent`. `editing`
 * is the allocation being changed (it may keep its past dates and an inactive person).
 */
export function allocationErrors(draft, { db, today, editing = null }) {
  const errors = {}
  if (!draft.projectId) errors.projectId = 'Choose the project.'
  if (!draft.targetId) errors.targetId = `Choose the ${draft.targetType === 'task' ? 'task' : 'function'}.`
  else if (draft.projectId) {
    const { functions, tasks } = assignableTargets(db, draft.projectId)
    const ids = draft.targetType === 'task' ? tasks.map(t => t.id) : functions.flatMap(g => g.items.map(f => f.id))
    const kept = editing && editing.target.type === draft.targetType && editing.target.id === draft.targetId
    if (!ids.includes(draft.targetId) && !kept) errors.targetId = 'Not open in this project; choose another.'
  }

  if (!draft.from) errors.from = 'Choose the start date.'
  if (!draft.to) errors.to = 'Choose the end date.'
  else if (draft.from && draft.to < draft.from) errors.to = 'Ends before it starts.'
  else if (!editing && draft.to < today) errors.to = 'Already over; choose a later end.'
  else if (draft.from && !workDaysIn(draft.from, draft.to).length) errors.to = 'No work day in this period.'
  if (draft.note.trim().length > NOTE_MAX) errors.note = `At most ${NOTE_MAX} characters; now ${draft.note.trim().length}.`

  if (!draft.rows.length) errors.rows = 'Add at least one person.'
  const seen = new Set()
  draft.rows.forEach((row, i) => {
    if (!row.person) errors[`row:${i}:person`] = 'Choose a person.'
    else if (seen.has(row.person)) errors[`row:${i}:person`] = 'Already in the list.'
    else {
      seen.add(row.person)
      const person = db.manpower.find(m => m.id === row.person)
      if (person?.active === false && editing?.person !== row.person) errors[`row:${i}:person`] = `${person.name} is inactive.`
      else if (!errors.from && !errors.to && !errors.targetId) {
        const clash = db.allocations.find(a => a.id !== editing?.id && a.person === row.person && a.target.type === draft.targetType
          && a.target.id === draft.targetId && a.from <= draft.to && draft.from <= a.to)
        if (clash) errors[`row:${i}:person`] = `Already on it from ${formatShort(clash.from)} to ${formatShort(clash.to)} (${clash.id}).`
      }
    }
    const pct = row.percent === '' ? NaN : Number(row.percent)
    if (row.percent === '') errors[`row:${i}:percent`] = 'Enter the share.'
    else if (!Number.isInteger(pct) || pct < 5 || pct > 100) errors[`row:${i}:percent`] = 'Whole number, 5 to 100.'
  })
  return errors
}

// ---------- What a person holds ----------

/**
 * Everything a person holds, from three sources: their assignment lines (which count in the load),
 * open tasks they are the assignee of, and open functions they are PIC of. Board and Function List
 * work without an assignment line is returned apart, because it does not count in the load.
 * Each item: { key, kind: 'function' | 'task', id, code, name, projectId, item (the record),
 * allocation? }. Result: { active, upcoming, ended, unplanned }.
 */
export function heldBy(db, personId, today) {
  const fnById = new Map(db.functions.map(f => [f.id, f]))
  const taskById = new Map(db.tasks.map(t => [t.id, t]))
  const describe = (kind, id) => {
    if (kind === 'task') {
      const t = taskById.get(id)
      return { code: id, name: t?.title ?? 'Task not found', item: t ?? null, projectId: t?.target?.type === 'project' ? t.target.id : null }
    }
    const f = fnById.get(id)
    return { code: f?.code ?? id, name: f?.name ?? 'Function not found', item: f ?? null, projectId: f?.projectId ?? null }
  }

  const lines = db.allocations.filter(a => a.person === personId)
  const byState = { active: [], upcoming: [], ended: [] }
  lines
    .sort((x, y) => x.from.localeCompare(y.from) || x.id.localeCompare(y.id))
    .forEach(a => {
      byState[allocationState(a, today)].push({ key: a.id, kind: a.target.type, id: a.target.id, ...describe(a.target.type, a.target.id), projectId: a.projectId, allocation: a })
    })

  // Open work on the board or in the Function List with no assignment line running now or later.
  const planned = new Set(lines.filter(a => a.to >= today).map(a => `${a.target.type}:${a.target.id}`))
  const unplanned = [
    ...db.tasks.filter(t => t.assignee === personId && t.status !== 'done' && !planned.has(`task:${t.id}`))
      .map(t => ({ key: `task:${t.id}`, kind: 'task', id: t.id, ...describe('task', t.id) })),
    ...db.functions.filter(f => f.pic === personId && f.status !== 'done' && !planned.has(`function:${f.id}`))
      .map(f => ({ key: `function:${f.id}`, kind: 'function', id: f.id, ...describe('function', f.id) })),
  ]
  return { ...byState, unplanned }
}

// ---------- Heatmap week range ----------

export const RANGE_MAX_WEEKS = 26
const isIsoDate = v => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v))

/** The default range: two weeks before the current week to five after it (8 weeks). */
export const defaultRange = thisWeek => ({ from: addDays(thisWeek, -14), to: addDays(thisWeek, 35) })

/**
 * The weeks the heatmap shows, from the URL's `from` and `to` (any day picks its week's Monday).
 * A missing or broken value falls back to the default; an end before the start swaps them, and a
 * range over RANGE_MAX_WEEKS is cut at that length. { from, to, weeks, cut, isDefault }
 */
export function heatRange(fromParam, toParam, thisWeek) {
  const base = defaultRange(thisWeek)
  let from = isIsoDate(fromParam) ? weekStart(fromParam) : base.from
  let to = isIsoDate(toParam) ? weekStart(toParam) : isIsoDate(fromParam) ? addDays(from, 49) : base.to
  if (to < from) [from, to] = [to, from]
  let count = Math.round((Date.parse(to) - Date.parse(from)) / 604800000) + 1
  const cut = count > RANGE_MAX_WEEKS
  if (cut) {
    count = RANGE_MAX_WEEKS
    to = addDays(from, 7 * (count - 1))
  }
  return { from, to, weeks: heatWeeks(from, count), cut, isDefault: from === base.from && to === base.to }
}

/** Ranges one click away, relative to the current week. */
export const QUICK_RANGES = [
  { id: 'around', label: 'Around this week (8 weeks)', range: w => defaultRange(w) },
  { id: 'next4', label: 'Next 4 weeks', range: w => ({ from: w, to: addDays(w, 21) }) },
  { id: 'next12', label: 'Next 12 weeks', range: w => ({ from: w, to: addDays(w, 77) }) },
  { id: 'last8', label: 'Last 8 weeks', range: w => ({ from: addDays(w, -49), to: w }) },
]

/** Heatmap "Show" filter: who has at least one week in the band or above within the range. */
export const LOAD_FILTERS = {
  all: { label: 'Everyone', test: () => true },
  full: { label: '80% and over', test: loads => loads.some(l => l && l.percent >= 80) },
  over: { label: 'Over 100%', test: loads => loads.some(l => l && l.percent > 100) },
}

// ---------- One heatmap cell: a person's week ----------

const WEEKDAY_NAMES = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri']

/**
 * A person's week in detail: each weekday with its load (or the day off), and each assignment line
 * that runs in the week with the work days it covers and the hours that makes. Null when the week
 * has no work day. { ...weekLoad, monday, days: [{ date, name, load, off }], lines: [{ allocation,
 * days, hours }] }
 */
export function weekDetail(allocations, member, monday, dayOffOf) {
  const load = weekLoad(allocations, member, monday)
  const days = WEEKDAY_NAMES.map((name, i) => {
    const date = addDays(monday, i)
    return { date, name, load: dayLoad(allocations, member.id, date), off: dayOffOf(date) }
  })
  if (!load) return { monday, days, lines: [], percent: null }
  const work = days.filter(d => d.load != null).map(d => d.date)
  const lines = load.items
    .map(a => {
      const covered = work.filter(d => a.from <= d && d <= a.to).length
      return { allocation: a, days: covered, hours: Math.round((a.percent / 100) * member.hoursPerDay * covered * 10) / 10 }
    })
    .filter(l => l.days > 0)
    .sort((x, y) => y.hours - x.hours || x.allocation.id.localeCompare(y.allocation.id))
  return { ...load, monday, days, lines }
}

// ---------- Overload check before saving an assignment ----------

/**
 * Who an assignment draft would push over 100% on some work day of its period, with what is left
 * to fit. `editingId` is the allocation being changed (left out of the current load). Per person:
 * { person, percent, peak, peakDay, overDays, workDays, fit, weeks: [{ monday, percent }] }, where
 * `fit` is the largest share that keeps every day at 100% or under (0 when there is no room).
 */
export function overloadCheck(allocations, manpower, draft, editingId = null) {
  if (!draft.from || !draft.to || draft.to < draft.from) return []
  const others = allocations.filter(a => a.id !== editingId)
  const days = workDaysIn(draft.from, draft.to)
  if (!days.length) return []
  return draft.rows.flatMap(row => {
    const person = manpower.find(m => m.id === row.person)
    const percent = Number(row.percent)
    if (!person || !Number.isFinite(percent)) return []
    const before = days.map(d => dayLoad(others, person.id, d))
    const after = before.map(l => l + percent)
    const overDays = after.filter(l => l > 100).length
    if (!overDays) return []
    const peak = Math.max(...after)
    const peakDay = days[after.indexOf(peak)]
    const fit = Math.max(0, 100 - Math.max(...before))
    const draftLine = { id: '__draft', person: person.id, percent, from: draft.from, to: draft.to }
    const weeks = heatWeeks(days[0], Math.round((Date.parse(weekStart(days.at(-1))) - Date.parse(weekStart(days[0]))) / 604800000) + 1)
      .map(monday => ({ monday, load: weekLoad([...others, draftLine], person, monday) }))
      .filter(w => w.load && w.load.percent > 100)
      .map(w => ({ monday: w.monday, percent: w.load.percent }))
    return [{ person, percent, peak, peakDay, overDays, workDays: days.length, fit, weeks }]
  })
}

// ---------- Overload markers ----------

export const OVERLOAD_LOOKAHEAD_WEEKS = 8

/**
 * Where a person goes over 100% from today through the next `weeks` weeks, day by day (a week's
 * average can hide a day over). { days: [{ date, load }], now (this week has a day over), first,
 * last, peak } or null when no work day goes over.
 */
export function overloadAhead(allocations, member, today, weeks = OVERLOAD_LOOKAHEAD_WEEKS) {
  const monday = weekStart(today)
  const end = addDays(monday, 7 * weeks - 3)
  const days = workDaysIn(today, end)
    .map(date => ({ date, load: dayLoad(allocations, member.id, date) }))
    .filter(d => d.load > 100)
  if (!days.length) return null
  const friday = addDays(monday, 4)
  return {
    days,
    now: days.some(d => d.date <= friday),
    first: days[0].date,
    last: days.at(-1).date,
    peak: Math.max(...days.map(d => d.load)),
  }
}
