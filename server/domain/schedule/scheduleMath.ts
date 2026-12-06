import type { WorkCalendar } from './workCalendar'

// Master Schedule maths, the server side of src/lib/schedule.js with the same steps: current
// (actual or forecast) dates, finish variance in work days, dependency conflicts, the critical path
// and phase roll-ups. Work days come from the project's calendar, holidays included (rule 5).

export const SCHEDULE_PHASES = ['Requirement', 'Design', 'Development', 'SIT', 'UAT', 'Go-Live', 'Hypercare'] as const
export type SchedulePhase = (typeof SCHEDULE_PHASES)[number]
export type DependencyType = 'FS' | 'SS' | 'FF'
export type ItemState = 'done' | 'late' | 'active' | 'planned'

export type ScheduleItem = {
  id: string
  phase: SchedulePhase
  name: string
  isMilestone: boolean
  baselineStart: string
  baselineEnd: string
  actualStart: string | null
  actualEnd: string | null
  // Work days of effort; null means the baseline's own work-day count.
  durationDays: number | null
  dependsOn: string | null
  dependencyType: DependencyType | null
}

export type CurrentDates = { start: string; end: string; forecast: boolean }

export type ScheduleRow<T extends ScheduleItem> = T & {
  progress: number
  current: CurrentDates
  days: number
  variance: number
  state: ItemState
  // The item's broken link to its predecessor, if any.
  conflict: boolean
  float: number
  critical: boolean
}

export type ScheduleLink = { from: string; to: string; type: DependencyType; conflict: boolean; critical: boolean }

export type SchedulePhaseSummary<T extends ScheduleItem> = {
  name: SchedulePhase
  start: string
  end: string
  days: number
  progress: number
  current: { start: string; end: string }
  variance: number
  items: ScheduleRow<T>[]
}

/**
 * Where an item stands on `today`, next to its baseline:
 * - start: the actual start; else today when the baseline start has passed; else the baseline start.
 * - end: the actual end; else for unfinished work the later of the baseline end moved by the start
 *   slip (an early start does not move it) and today plus the work days still left (duration ×
 *   (1 − progress)). Done without an actual end keeps the baseline end.
 * A milestone not reached yet is due on its baseline day, or today once that has passed.
 */
export function currentDates(item: ScheduleItem, progress: number, today: string, cal: WorkCalendar): CurrentDates {
  if (item.isMilestone) {
    const date = item.actualEnd ?? (item.baselineEnd < today ? today : item.baselineEnd)
    return { start: date, end: date, forecast: !item.actualEnd }
  }
  const days = item.durationDays ?? cal.workDays(item.baselineStart, item.baselineEnd)
  const start = item.actualStart ?? (item.baselineStart < today ? today : item.baselineStart)
  if (item.actualEnd) return { start, end: item.actualEnd, forecast: false }
  if (progress >= 100) return { start, end: item.baselineEnd, forecast: false }
  const slip = cal.workDaysDiff(item.baselineStart, start)
  const shifted = slip > 0 ? cal.addWorkDays(item.baselineEnd, slip) : item.baselineEnd
  const left = Math.ceil(days * (1 - progress / 100))
  const fromToday = cal.addWorkDays(today, Math.max(0, left - 1))
  return { start, end: shifted > fromToday ? shifted : fromToday, forecast: true }
}

export function itemState({ progress, variance, actualStart }: { progress: number; variance: number; actualStart: string | null }): ItemState {
  if (progress >= 100) return 'done'
  if (variance > 0) return 'late'
  if (progress > 0 || actualStart) return 'active'
  return 'planned'
}

type Draft<T extends ScheduleItem> = T & { progress: number; current: CurrentDates }
type Row<T extends ScheduleItem> = Draft<T> & { days: number; variance: number; state: ItemState }
type Link<T extends ScheduleItem> = { from: Row<T>; to: Row<T>; type: DependencyType; conflict: boolean }

/**
 * A milestone not reached yet marks the end of its predecessor's work, so it cannot come before it:
 * its forecast moves to the predecessor's end (FS, FF) or start (SS) when that is later. Chains of
 * milestones follow in a few passes. Other items keep their own forecast; a broken link shows as a
 * conflict instead.
 */
function followPredecessors<T extends ScheduleItem>(rows: Draft<T>[]) {
  const byId = new Map(rows.map(r => [r.id, r]))
  for (let pass = 0; pass < rows.length; pass += 1) {
    let moved = false
    for (const row of rows) {
      const from = row.isMilestone && !row.actualEnd && row.dependsOn ? byId.get(row.dependsOn) : undefined
      if (!from) continue
      const after = row.dependencyType === 'SS' ? from.current.start : from.current.end
      if (after > row.current.end) {
        row.current = { start: after, end: after, forecast: true }
        moved = true
      }
    }
    if (!moved) return
  }
}

/**
 * Links between rows on their current dates. A link conflicts when the successor is not done and
 * its dates break the rule: FS starts before the predecessor finishes, SS starts before it starts,
 * FF finishes before it finishes. The same day is fine.
 */
function dependencyLinks<T extends ScheduleItem>(rows: Row<T>[]): Link<T>[] {
  const byId = new Map(rows.map(r => [r.id, r]))
  return rows
    .filter(r => r.dependsOn && byId.has(r.dependsOn))
    .map(to => {
      const from = byId.get(to.dependsOn!)!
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
 * Float = work days from the current end to the latest finish; unfinished items with a float of 0
 * or less are critical.
 */
function criticalPath<T extends ScheduleItem>(rows: Row<T>[], links: Link<T>[], cal: WorkCalendar) {
  const result = new Map<string, { float: number; critical: boolean }>()
  if (!rows.length) return result
  const finish = rows.reduce((max, r) => (r.current.end > max ? r.current.end : max), rows[0].current.end)
  const successors = new Map<string, Link<T>[]>()
  for (const l of links) successors.set(l.from.id, [...(successors.get(l.from.id) ?? []), l])
  const late = new Map<string, { lf: string; ls: string }>()
  // Items whose latest dates are being worked out: a link back into one (a loop in bad data)
  // adds no bound instead of recursing forever.
  const open = new Set<string>()
  const latest = (row: Row<T>): { lf: string; ls: string } => {
    const known = late.get(row.id)
    if (known) return known
    open.add(row.id)
    const length = row.isMilestone ? 0 : cal.workDaysDiff(row.current.start, row.current.end)
    let lf = finish
    for (const link of successors.get(row.id) ?? []) {
      if (open.has(link.to.id)) continue
      const next = latest(link.to)
      const bound = link.type === 'SS' ? cal.shiftWorkDays(next.ls, length)
        : link.type === 'FF' ? next.lf
          : link.to.isMilestone ? next.ls : cal.subWorkDays(next.ls, 1)
      if (bound < lf) lf = bound
    }
    const value = { lf, ls: cal.shiftWorkDays(lf, -length) }
    open.delete(row.id)
    late.set(row.id, value)
    return value
  }
  for (const r of rows) {
    const float = cal.workDaysDiff(r.current.end, latest(r).lf)
    result.set(r.id, { float, critical: r.state !== 'done' && float <= 0 })
  }
  return result
}

const earliest = (dates: string[]) => dates.reduce((min, d) => (d < min ? d : min))
const latestOf = (dates: string[]) => dates.reduce((max, d) => (d > max ? d : max))

/**
 * The schedule of one project on `today`: rows with current dates, variance, state, float and
 * critical flag; links between them; and phases in PRD order (empty phases left out), each with
 * its items by baseline start, its span, work-day weighted progress and variance.
 * `progressOf(item)`: a linked function's or task's progress, or the item's own. A milestone is
 * 100% once it has an actual date and 0% before.
 */
export function buildSchedule<T extends ScheduleItem>(items: T[], progressOf: (item: T) => number, today: string, cal: WorkCalendar) {
  const drafts: Draft<T>[] = items.map(item => {
    const progress = item.isMilestone ? (item.actualEnd ? 100 : 0) : progressOf(item)
    return { ...item, progress, current: currentDates(item, progress, today, cal) }
  })
  followPredecessors(drafts)
  const rows: Row<T>[] = drafts.map(row => {
    const variance = cal.workDaysDiff(row.baselineEnd, row.current.end)
    const days = row.isMilestone ? 0 : cal.workDays(row.baselineStart, row.baselineEnd)
    return { ...row, days, variance, state: itemState({ progress: row.progress, variance, actualStart: row.actualStart }) }
  })
  const links = dependencyLinks(rows)
  const conflicted = new Set(links.filter(l => l.conflict).map(l => l.to.id))
  const cpm = criticalPath(rows, links, cal)
  const full: ScheduleRow<T>[] = rows.map(r => ({ ...r, conflict: conflicted.has(r.id), ...cpm.get(r.id)! }))
  const byId = new Map(full.map(r => [r.id, r]))

  const phases: SchedulePhaseSummary<T>[] = []
  for (const name of SCHEDULE_PHASES) {
    const children = full
      .filter(r => r.phase === name)
      .sort((a, b) => a.baselineStart.localeCompare(b.baselineStart) || a.baselineEnd.localeCompare(b.baselineEnd))
    if (!children.length) continue
    const start = earliest(children.map(r => r.baselineStart))
    const end = latestOf(children.map(r => r.baselineEnd))
    const current = { start: earliest(children.map(r => r.current.start)), end: latestOf(children.map(r => r.current.end)) }
    // Work-day weighted, so a 30-day item counts more than a 5-day one. Milestones weigh nothing.
    const work = children.filter(r => !r.isMilestone)
    const weight = work.reduce((sum, r) => sum + r.days, 0)
    const progress = weight ? Math.round(work.reduce((sum, r) => sum + r.progress * r.days, 0) / weight) : 0
    phases.push({ name, start, end, days: cal.workDays(start, end), progress, current, variance: cal.workDaysDiff(end, current.end), items: children })
  }

  const scheduleLinks: ScheduleLink[] = links.map(l => ({
    from: l.from.id,
    to: l.to.id,
    type: l.type,
    conflict: l.conflict,
    critical: byId.get(l.from.id)!.critical && byId.get(l.to.id)!.critical,
  }))
  return { phases, rows: full, links: scheduleLinks }
}
