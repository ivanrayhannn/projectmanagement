// Master Schedule maths: current (actual or forecast) dates, finish variance and phase roll-ups.
// Pure functions over `gantt_items`-shaped rows (see data/schedule.js) so the backend can match them.
import { SCHEDULE_PHASES } from '../data/schedule.js'
import { TODAY, addWorkDays, shiftWorkDays, subWorkDays, workDays, workDaysDiff } from './dates.js'

/**
 * Where an item stands now, next to its baseline:
 * - start: the actual start; else today when the baseline start has passed; else the baseline start.
 * - end: the actual end; else for unfinished work the later of the baseline end moved by the start
 *   start slip (in work days; an early start does not move it) and today plus the work days still left
 *   (duration × (1 − progress); the duration is `durationDays`, else the baseline's work days). Done without an
 *   actual end keeps the baseline end.
 * `forecast` is true when the end is an estimate. Variance is in work days, positive = later.
 */
export function currentDates(item, progress, today = TODAY) {
  const days = item.isMilestone ? 0 : item.durationDays ?? workDays(item.baselineStart, item.baselineEnd)
  if (item.isMilestone) {
    const date = item.actualEnd ?? (item.baselineEnd < today ? today : item.baselineEnd)
    return { start: date, end: date, forecast: !item.actualEnd }
  }
  const start = item.actualStart ?? (item.baselineStart < today ? today : item.baselineStart)
  if (item.actualEnd) return { start, end: item.actualEnd, forecast: false }
  if (progress >= 100) return { start, end: item.baselineEnd, forecast: false }
  const slip = workDaysDiff(item.baselineStart, start)
  const shifted = slip > 0 ? addWorkDays(item.baselineEnd, slip) : item.baselineEnd
  const left = Math.ceil(days * (1 - progress / 100))
  const fromToday = addWorkDays(today, Math.max(0, left - 1))
  return { start, end: shifted > fromToday ? shifted : fromToday, forecast: true }
}

export function itemState({ progress, variance, actualStart }) {
  if (progress >= 100) return 'done'
  if (variance > 0) return 'late'
  if (progress > 0 || actualStart) return 'active'
  return 'planned'
}

export const DEPENDENCY_TYPES = {
  FS: 'finish to start',
  SS: 'start to start',
  FF: 'finish to finish',
}

/**
 * Dependency links between rows (current dates): { from, to, type, conflict }. A link conflicts
 * when the successor is not done and its dates break the rule: FS starts before the predecessor
 * finishes, SS starts before it starts, FF finishes before it finishes. Same day is fine.
 */
export function dependencyLinks(rows) {
  const byId = new Map(rows.map(r => [r.id, r]))
  return rows
    .filter(r => r.dependsOn && byId.has(r.dependsOn))
    .map(to => {
      const from = byId.get(to.dependsOn)
      const type = to.dependencyType ?? 'FS'
      const broken = type === 'SS' ? to.current.start < from.current.start
        : type === 'FF' ? to.current.end < from.current.end
          : to.current.start < from.current.end
      return { from, to, type, conflict: to.state !== 'done' && broken }
    })
}

/**
 * Critical path by a backward pass over the current dates. Every item must finish by its latest
 * finish: the project's last date, or what its successors allow. FS: the successor's latest start
 * (a milestone can fall on the day its predecessor ends; a task starts the next work day). SS: the
 * successor's latest start plus the item's own length. FF: the successor's latest finish.
 * Float = work days from the current end to the latest finish; unfinished items with float of 0 or
 * less are critical. Returns Map id → { float, critical }.
 */
export function criticalPath(rows, links) {
  if (!rows.length) return new Map()
  const finish = rows.reduce((max, r) => (r.current.end > max ? r.current.end : max), rows[0].current.end)
  const successors = new Map()
  links.forEach(l => successors.set(l.from.id, [...(successors.get(l.from.id) ?? []), l]))
  const late = new Map()
  const latest = row => {
    if (late.has(row.id)) return late.get(row.id)
    const length = row.isMilestone ? 0 : workDaysDiff(row.current.start, row.current.end)
    let lf = finish
    for (const link of successors.get(row.id) ?? []) {
      const next = latest(link.to)
      const bound = link.type === 'SS' ? shiftWorkDays(next.ls, length)
        : link.type === 'FF' ? next.lf
          : link.to.isMilestone ? next.ls : subWorkDays(next.ls, 1)
      if (bound < lf) lf = bound
    }
    const result = { lf, ls: shiftWorkDays(lf, -length) }
    late.set(row.id, result)
    return result
  }
  return new Map(rows.map(r => {
    const float = workDaysDiff(r.current.end, latest(r).lf)
    return [r.id, { float, critical: r.state !== 'done' && float <= 0 }]
  }))
}

/**
 * A milestone not reached yet marks the end of its predecessor's work, so it cannot come before it:
 * its forecast moves to the predecessor's end (FS, FF) or start (SS) when that is later. Chains of
 * milestones follow in a few passes. Other items keep their own forecast; a broken link between
 * them shows as a conflict instead.
 */
function followPredecessors(rows) {
  const byId = new Map(rows.map(r => [r.id, r]))
  for (let pass = 0; pass < rows.length; pass += 1) {
    let moved = false
    rows.forEach(row => {
      const from = row.isMilestone && !row.actualEnd && row.dependsOn ? byId.get(row.dependsOn) : null
      if (!from) return
      const after = row.dependencyType === 'SS' ? from.current.start : from.current.end
      if (after > row.current.end) {
        row.current = { start: after, end: after, forecast: true }
        moved = true
      }
    })
    if (!moved) return
  }
}

const earliest = (list, key) => list.reduce((min, r) => (r[key] < min ? r[key] : min), list[0][key])
const latest = (list, key) => list.reduce((max, r) => (r[key] > max ? r[key] : max), list[0][key])

/**
 * Items of one project grouped by phase (PRD order). `progressOf(item)` gives an item's progress
 * (a linked function's roll-up, or the item's own). Each row gets days, progress, current
 * { start, end, forecast }, variance, state, `conflict` (its broken dependency link or null), and
 * `float` / `critical` (see criticalPath); links get `critical` when both ends are critical;
 * each phase the same over its items. `links` are the dependency links (see dependencyLinks).
 */
export function buildSchedule(items, progressOf, today = TODAY) {
  const drafts = items.map(item => {
    const progress = item.isMilestone ? (item.actualEnd ? 100 : 0) : progressOf(item)
    return { ...item, progress, current: currentDates(item, progress, today) }
  })
  followPredecessors(drafts)
  const rows = drafts.map(row => {
    const variance = workDaysDiff(row.baselineEnd, row.current.end)
    const days = row.isMilestone ? 0 : workDays(row.baselineStart, row.baselineEnd)
    const full = { ...row, days, variance }
    return { ...full, state: itemState(full) }
  })
  const links = dependencyLinks(rows)
  const conflictOf = new Map(links.filter(l => l.conflict).map(l => [l.to.id, l]))
  rows.forEach(r => { r.conflict = conflictOf.get(r.id) ?? null })
  const cpm = criticalPath(rows, links)
  rows.forEach(r => Object.assign(r, cpm.get(r.id)))
  links.forEach(l => { l.critical = l.from.critical && l.to.critical })
  const phases = SCHEDULE_PHASES.map(name => {
    const children = rows
      .filter(r => r.phase === name)
      .sort((a, b) => a.baselineStart.localeCompare(b.baselineStart) || a.baselineEnd.localeCompare(b.baselineEnd))
    if (!children.length) return null
    const start = earliest(children, 'baselineStart')
    const end = latest(children, 'baselineEnd')
    const current = {
      start: children.map(r => r.current.start).reduce((a, b) => (b < a ? b : a)),
      end: children.map(r => r.current.end).reduce((a, b) => (b > a ? b : a)),
    }
    // Phase progress: work-day weighted, so a 30-day item counts more than a 5-day one. Milestones weigh nothing.
    const work = children.filter(r => !r.isMilestone)
    const weight = work.reduce((sum, r) => sum + r.days, 0)
    const progress = weight ? Math.round(work.reduce((sum, r) => sum + r.progress * r.days, 0) / weight) : 0
    return { name, children, start, end, days: workDays(start, end), progress, current, variance: workDaysDiff(end, current.end) }
  }).filter(Boolean)
  return { phases, rows, links }
}
