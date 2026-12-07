import { phaseNames } from './phaseNames'
import { and, asc, desc, eq, gte, inArray, isNull, or } from 'drizzle-orm'
import { alias } from 'drizzle-orm/pg-core'
import { z } from 'zod'
import type { Db, Tx } from '../../db/client'
import { functions, ganttItems, holidays, projects, scheduleRevisions, tasks, users } from '../../db/schema'
import { jakartaToday } from '../portfolio/scope'
import { buildSchedule, type ItemState, type ScheduleItem, type ScheduleLink } from './scheduleMath'
import { workCalendar } from './workCalendar'

/** asOf: the day the schedule is read on (default today in Asia/Jakarta): forecasts, variance and late items follow it. */
export const scheduleQuery = z.object({
  asOf: z.iso.date({ message: 'Use a date like 2026-11-26.' }).optional(),
})
export type ScheduleQuery = z.infer<typeof scheduleQuery>

type Person = { id: string; name: string }

export type GanttRow = {
  id: string
  name: string
  phase: ScheduleItem['phase']
  isMilestone: boolean
  // The Function List row or task the item follows; its progress counts for the item.
  function: { id: string; code: string; name: string } | null
  task: { id: string; code: string; title: string } | null
  baseline: { start: string; end: string; version: number | null }
  actual: { start: string | null; end: string | null }
  // Actual dates, or the forecast while the item is not finished.
  current: { start: string; end: string; forecast: boolean }
  durationDays: number | null
  // Work days of the baseline (0 for a milestone).
  days: number
  // Work days the current end is past (+) or before (−) the baseline end.
  variance: number
  progress: number
  state: ItemState
  dependsOn: { id: string; type: 'FS' | 'SS' | 'FF' } | null
  // The link to the predecessor is broken on the current dates.
  conflict: boolean
  float: number
  critical: boolean
}

export type GanttTimeline = {
  project: { id: string; code: string; name: string }
  asOf: string
  // The approved revision the baseline dates come from, and a revision waiting for a decision.
  baseline: { version: number; decidedAt: string; decidedBy: Person } | null
  pending: { id: string; version: number; reason: string; requestedAt: string; requestedBy: Person } | null
  summary: {
    items: number
    milestones: number
    late: number
    critical: number
    // Work days the most critical item is past its latest finish (0 when none is).
    worstFloat: number
    // Baseline span of the schedule, and the span on current dates.
    start: string | null
    end: string | null
    current: { start: string | null; end: string | null }
  }
  // Days off besides weekends between the schedule's first and last date.
  holidays: { date: string; name: string; projectOnly: boolean }[]
  phases: {
    name: ScheduleItem['phase']
    // What the project calls the phase (schedule_phase_names), its standard name otherwise.
    label: string
    start: string
    end: string
    days: number
    progress: number
    current: { start: string; end: string }
    variance: number
    items: GanttRow[]
  }[]
  links: ScheduleLink[]
}

const decider = alias(users, 'decider')

/**
 * The Master Schedule of a project as the Gantt shows it, on `asOf`, or null when the project
 * does not exist. Items take their progress from a linked function (its rolled-up figure) or task,
 * else their own. Work days skip weekends and the company's and the project's holidays.
 */
export async function loadGanttTimeline(db: Db | Tx, projectId: string, query: ScheduleQuery = {}, { today = jakartaToday() } = {}): Promise<{ data: GanttTimeline } | null> {
  const asOf = query.asOf ?? today
  const [project] = await db.select({ id: projects.id, code: projects.code, name: projects.name }).from(projects).where(eq(projects.id, projectId))
  if (!project) return null

  const rows = await db
      .select({
        item: ganttItems,
        fn: { id: functions.id, code: functions.functionCode, name: functions.name, progress: functions.progressPercent },
        task: { id: tasks.id, code: tasks.code, title: tasks.title, progress: tasks.progressPercent, status: tasks.status },
      })
      .from(ganttItems)
      .leftJoin(functions, eq(functions.id, ganttItems.functionId))
      .leftJoin(tasks, eq(tasks.id, ganttItems.taskId))
      .where(eq(ganttItems.projectId, projectId))
      .orderBy(asc(ganttItems.orderIndex))
  const revisions = await db
      .select({
        id: scheduleRevisions.id,
        version: scheduleRevisions.version,
        status: scheduleRevisions.status,
        reason: scheduleRevisions.reason,
        requestedAt: scheduleRevisions.requestedAt,
        requestedBy: { id: users.id, name: users.name },
        decidedAt: scheduleRevisions.decidedAt,
        decidedBy: { id: decider.id, name: decider.name },
      })
      .from(scheduleRevisions)
      .innerJoin(users, eq(users.id, scheduleRevisions.requestedBy))
      .leftJoin(decider, eq(decider.id, scheduleRevisions.decidedBy))
      .where(eq(scheduleRevisions.projectId, projectId))
      .orderBy(desc(scheduleRevisions.version))

  const items = rows.map(({ item, fn, task }) => ({
    id: item.id,
    phase: item.phase,
    name: item.name,
    isMilestone: item.isMilestone,
    baselineStart: item.baselineStart,
    baselineEnd: item.baselineEnd,
    actualStart: item.actualStart,
    actualEnd: item.actualEnd,
    durationDays: item.durationDays,
    dependsOn: item.dependsOnId,
    dependencyType: item.dependencyType,
    baselineVersion: item.baselineVersion,
    ownProgress: item.progressPercent,
    fn: fn?.id ? fn : null,
    task: task?.id ? task : null,
  }))

  // The calendar covers every date the schedule can reach: baselines, actuals, and forecasts after asOf.
  const dates = items.flatMap(i => [i.baselineStart, i.baselineEnd, i.actualStart, i.actualEnd]).filter((d): d is string => Boolean(d))
  const from = dates.length ? dates.reduce((a, b) => (b < a ? b : a)) : asOf
  const until = [...dates, asOf].reduce((a, b) => (b > a ? b : a))
  const daysOff = await db
    .select({ date: holidays.holidayDate, name: holidays.name, projectId: holidays.projectId })
    .from(holidays)
    .where(and(or(isNull(holidays.projectId), eq(holidays.projectId, projectId)), gte(holidays.holidayDate, from)))
    .orderBy(asc(holidays.holidayDate))
  const cal = workCalendar(daysOff.map(h => h.date))

  const progressOf = (i: (typeof items)[number]) => {
    if (i.fn) return i.fn.progress
    if (i.task) return i.task.status === 'done' ? 100 : i.task.progress
    return i.ownProgress
  }
  const schedule = buildSchedule(items, progressOf, asOf, cal)

  const row = (r: (typeof schedule.rows)[number]): GanttRow => ({
    id: r.id,
    name: r.name,
    phase: r.phase,
    isMilestone: r.isMilestone,
    function: r.fn ? { id: r.fn.id, code: r.fn.code, name: r.fn.name } : null,
    task: r.task ? { id: r.task.id, code: r.task.code, title: r.task.title } : null,
    baseline: { start: r.baselineStart, end: r.baselineEnd, version: r.baselineVersion },
    actual: { start: r.actualStart, end: r.actualEnd },
    current: r.current,
    durationDays: r.durationDays,
    days: r.days,
    variance: r.variance,
    progress: r.progress,
    state: r.state,
    dependsOn: r.dependsOn ? { id: r.dependsOn, type: r.dependencyType ?? 'FS' } : null,
    conflict: r.conflict,
    float: r.float,
    critical: r.critical,
  })

  const labels = new Map((await phaseNames(db, projectId)).map(p => [p.phase, p.label]))
  const approved = revisions.find(r => r.status === 'Approved')
  const pending = revisions.find(r => r.status === 'Pending')
  const critical = schedule.rows.filter(r => r.critical)
  const phases = schedule.phases
  const currentStart = schedule.rows.length ? schedule.rows.map(r => r.current.start).reduce((a, b) => (b < a ? b : a)) : null
  const currentEnd = schedule.rows.length ? schedule.rows.map(r => r.current.end).reduce((a, b) => (b > a ? b : a)) : null
  const lastDate = [until, currentEnd ?? until].reduce((a, b) => (b > a ? b : a))

  return {
    data: {
      project,
      asOf,
      baseline: approved ? { version: approved.version, decidedAt: approved.decidedAt!.toISOString(), decidedBy: approved.decidedBy! } : null,
      pending: pending ? { id: pending.id, version: pending.version, reason: pending.reason, requestedAt: pending.requestedAt.toISOString(), requestedBy: pending.requestedBy } : null,
      summary: {
        items: schedule.rows.length,
        milestones: schedule.rows.filter(r => r.isMilestone).length,
        late: schedule.rows.filter(r => r.state === 'late').length,
        critical: critical.length,
        worstFloat: critical.reduce((min, r) => Math.min(min, r.float), 0),
        start: phases[0]?.start ?? null,
        end: phases.length ? phases[phases.length - 1].end : null,
        current: { start: currentStart, end: currentEnd },
      },
      holidays: daysOff.filter(h => h.date <= lastDate).map(h => ({ date: h.date, name: h.name, projectOnly: h.projectId !== null })),
      phases: phases.map(p => ({ ...p, label: labels.get(p.name) ?? p.name, items: p.items.map(row) })),
      links: schedule.links,
    },
  }
}

/**
 * Stores the critical path worked out on `today` in gantt_items.is_critical_path, the cache list
 * queries read. Call it inside the transaction that changed the schedule. Returns the critical count.
 */
export async function refreshCriticalPath(tx: Tx, projectId: string, today: string): Promise<number> {
  const timeline = await loadGanttTimeline(tx, projectId, { asOf: today }, { today })
  const critical = (timeline?.data.phases ?? []).flatMap(p => p.items).filter(r => r.critical).map(r => r.id)
  await tx.update(ganttItems).set({ isCriticalPath: false }).where(eq(ganttItems.projectId, projectId))
  if (critical.length) await tx.update(ganttItems).set({ isCriticalPath: true }).where(and(eq(ganttItems.projectId, projectId), inArray(ganttItems.id, critical)))
  return critical.length
}

/** The work-day calendar of a project: weekends, the company's holidays and the project's own. */
export async function projectCalendar(db: Db | Tx, projectId: string) {
  const daysOff = await db
    .select({ date: holidays.holidayDate })
    .from(holidays)
    .where(or(isNull(holidays.projectId), eq(holidays.projectId, projectId)))
  return workCalendar(daysOff.map(h => h.date))
}
