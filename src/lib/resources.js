// Manpower load (PRD Module 4): how much of each person's work days their allocations take, per
// day and per week, on the work calendar (weekends and days off do not count).
import { addDays, weekStart } from './dates.js'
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
