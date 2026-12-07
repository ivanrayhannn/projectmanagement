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
