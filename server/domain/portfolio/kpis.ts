import { eq, sql } from 'drizzle-orm'
import type { Db } from '../../db/client'
import { projects, users } from '../../db/schema'
import type { PortfolioFilters } from './projectQuery'
import { addDays, jakartaToday, latestSnapshots, projectScope } from './scope'

type Status = 'on-track' | 'at-risk' | 'delayed' | 'closed'

/** One project's figures at asOf and a week earlier; null where no snapshot or count exists. */
export type KpiInput = {
  id: string
  code: string
  name: string
  status: Status
  plan: number | null
  actual: number
  tasks: number | null
  overdue: number | null
  previousTasks: number | null
  previousOverdue: number | null
}

export type PortfolioKpis = {
  projects: { total: number; byStatus: Record<Status, number> }
  tasks: {
    total: number
    done: number
    /** Share of all tasks that are done, 0 to 100. */
    donePct: number
    /** Change since the previous week; null unless every project recorded its count then. */
    delta: number | null
  }
  overdue: {
    total: number
    /** Share of open tasks that are overdue, 0 to 100. */
    pctOfOpen: number
    delta: number | null
    /** The two projects with the most overdue tasks. */
    hotspots: { id: string; code: string; name: string; overdue: number }[]
  }
  planVsActual: {
    /** Task-weighted plan and actual % across projects with a snapshot; null when none has one. */
    plan: number | null
    actual: number | null
    /** actual - plan in points; negative is behind plan. */
    gap: number | null
    projectsWithoutSnapshot: number
  }
  /** Needs task assignments (Resources module); null until that data exists. */
  manpower: null
}

const sum = (values: number[]) => values.reduce((total, v) => total + v, 0)
const pct = (part: number, whole: number) => (whole ? Math.round((part / whole) * 100) : 0)

// Week-over-week change, only when every project recorded the count both weeks.
function delta(rows: KpiInput[], now: (r: KpiInput) => number | null, before: (r: KpiInput) => number | null) {
  if (!rows.length || rows.some(r => now(r) == null || before(r) == null)) return null
  return sum(rows.map(r => now(r)! - before(r)!))
}

/**
 * The four KPI cards of the Portfolio Dashboard from the projects in view. Same formulas as the
 * dashboard (taskFigures and weightedProgress): done tasks = tasks x actual %, plan and actual
 * weighted by task count. With no task counts at all, plan and actual are a plain average.
 */
export function computeKpis(rows: KpiInput[]): PortfolioKpis {
  const byStatus: Record<Status, number> = { 'on-track': 0, 'at-risk': 0, delayed: 0, closed: 0 }
  rows.forEach(r => (byStatus[r.status] += 1))

  const tasks = sum(rows.map(r => r.tasks ?? 0))
  const done = Math.round(sum(rows.map(r => ((r.tasks ?? 0) * r.actual) / 100)))
  const overdue = sum(rows.map(r => r.overdue ?? 0))

  const measured = rows.filter(r => r.plan != null)
  const weight = sum(measured.map(r => r.tasks ?? 0))
  const weighted = (value: (r: KpiInput) => number) =>
    weight ? Math.round(sum(measured.map(r => value(r) * (r.tasks ?? 0))) / weight) : Math.round(sum(measured.map(value)) / measured.length)
  const plan = measured.length ? weighted(r => r.plan!) : null
  const actual = measured.length ? weighted(r => r.actual) : null

  return {
    projects: { total: rows.length, byStatus },
    tasks: { total: tasks, done, donePct: pct(done, tasks), delta: delta(rows, r => r.tasks, r => r.previousTasks) },
    overdue: {
      total: overdue,
      pctOfOpen: pct(overdue, tasks - done),
      delta: delta(rows, r => r.overdue, r => r.previousOverdue),
      hotspots: rows
        .filter(r => (r.overdue ?? 0) > 0)
        .sort((a, b) => b.overdue! - a.overdue! || a.name.localeCompare(b.name))
        .slice(0, 2)
        .map(r => ({ id: r.id, code: r.code, name: r.name, overdue: r.overdue! })),
    },
    planVsActual: { plan, actual, gap: plan == null || actual == null ? null : actual - plan, projectsWithoutSnapshot: rows.length - measured.length },
    manpower: null,
  }
}

export type KpiResponse = { data: PortfolioKpis; meta: { asOf: string; comparedWith: string; filtered: boolean } }

/** KPIs for the projects the filters cover, at asOf, compared with the week before. */
export async function loadPortfolioKpis(db: Db, filters: PortfolioFilters, { today = jakartaToday() } = {}): Promise<KpiResponse> {
  const asOf = filters.asOf ?? today
  const comparedWith = addDays(asOf, -7)
  const now = latestSnapshots(db, asOf, 'now')
  const before = latestSnapshots(db, comparedWith, 'before')

  const rows = await db
    .select({
      id: projects.id,
      code: projects.code,
      name: projects.name,
      status: projects.status,
      plan: now.plan,
      actual: sql<string>`coalesce(${now.actual}, ${projects.progressPercent})`,
      tasks: now.tasks,
      overdue: now.overdue,
      snapshotDate: now.snapshotDate,
      previousSnapshotDate: before.snapshotDate,
      previousTasks: before.tasks,
      previousOverdue: before.overdue,
    })
    .from(projects)
    .innerJoin(users, eq(users.id, projects.picId))
    .leftJoin(now, eq(now.projectId, projects.id))
    .leftJoin(before, eq(before.projectId, projects.id))
    .where(projectScope(filters))

  const num = (v: unknown) => (v == null ? null : Number(v))
  const input: KpiInput[] = rows.map(r => {
    // No snapshot since the week before: the same figures on both sides are not a change.
    const stale = r.snapshotDate != null && r.snapshotDate === r.previousSnapshotDate
    return {
      id: r.id,
      code: r.code,
      name: r.name,
      status: r.status,
      plan: num(r.plan),
      actual: Number(r.actual),
      tasks: num(r.tasks),
      overdue: num(r.overdue),
      previousTasks: stale ? null : num(r.previousTasks),
      previousOverdue: stale ? null : num(r.previousOverdue),
    }
  })
  const filtered = filters.category !== 'all' || Boolean(filters.status || filters.pic || filters.q)
  return { data: computeKpis(input), meta: { asOf, comparedWith, filtered } }
}
