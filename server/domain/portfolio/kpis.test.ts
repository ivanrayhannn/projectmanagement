import { sql } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { PROJECTS } from '../../../src/data/portfolio.js'
import { taskFigures } from '../../../src/pages/portfolio-dashboard/KpiRow.jsx'
import { demoDatabase, testDatabaseUrl } from '../../test/database'
import { computeKpis, loadPortfolioKpis, type KpiInput } from './kpis'
import { portfolioFilters } from './projectQuery'

const TODAY = '2026-12-06'

// The dashboard's plan vs actual (weightedProgress in PortfolioDashboard.jsx): weighted by tasks.
function dashboardPlanActual(list: typeof PROJECTS) {
  const weight = list.reduce((s, p) => s + p.tasks, 0) || 1
  return {
    plan: Math.round(list.reduce((s, p) => s + p.plan * p.tasks, 0) / weight),
    actual: Math.round(list.reduce((s, p) => s + p.actual * p.tasks, 0) / weight),
  }
}

const demoInput = (list = PROJECTS): KpiInput[] =>
  list.map(p => ({ id: p.id, code: p.code, name: p.name, status: p.status as KpiInput['status'], plan: p.plan, actual: p.actual, tasks: p.tasks, overdue: p.overdue, previousTasks: null, previousOverdue: null }))

describe('computeKpis', () => {
  it('gives the same tasks, overdue and plan vs actual as the dashboard', () => {
    const kpis = computeKpis(demoInput())
    const f = taskFigures(PROJECTS)
    expect(kpis.tasks).toMatchObject({ total: f.tasks, done: f.done, donePct: f.donePct })
    expect(kpis.overdue).toMatchObject({ total: f.overdue, pctOfOpen: f.overduePct })
    expect(kpis.overdue.hotspots.map(h => h.overdue)).toEqual(f.hotspots.map((h: { count: number }) => h.count))
    const { plan, actual } = dashboardPlanActual(PROJECTS)
    expect(kpis.planVsActual).toEqual({ plan, actual, gap: actual - plan, projectsWithoutSnapshot: 0 })
  })

  it('matches the dashboard for every category filter', () => {
    for (const category of ['after-order', 'before-order', 'cr']) {
      const list = PROJECTS.filter(p => p.category === category)
      const kpis = computeKpis(demoInput(list))
      expect(kpis.tasks.total).toBe(taskFigures(list).tasks)
      expect(kpis.planVsActual.gap).toBe(dashboardPlanActual(list).actual - dashboardPlanActual(list).plan)
    }
  })

  it('counts projects by status', () => {
    expect(computeKpis(demoInput()).projects).toEqual({ total: 7, byStatus: { 'on-track': 3, 'at-risk': 3, delayed: 1, closed: 0 } })
  })

  it('reports no figures for an empty view', () => {
    expect(computeKpis([])).toEqual({
      projects: { total: 0, byStatus: { 'on-track': 0, 'at-risk': 0, delayed: 0, closed: 0 } },
      tasks: { total: 0, done: 0, donePct: 0, delta: null },
      overdue: { total: 0, pctOfOpen: 0, delta: null, hotspots: [] },
      planVsActual: { plan: null, actual: null, gap: null, projectsWithoutSnapshot: 0 },
      manpower: null,
    })
  })

  it('gives a delta only when every project recorded last week', () => {
    const rows: KpiInput[] = demoInput().map(r => ({ ...r, previousTasks: r.tasks! - 10, previousOverdue: r.overdue! - 1 }))
    expect(computeKpis(rows).tasks.delta).toBe(70)
    expect(computeKpis(rows).overdue.delta).toBe(7)
    rows[3].previousTasks = null
    expect(computeKpis(rows).tasks.delta).toBeNull()
    expect(computeKpis(rows).overdue.delta).toBe(7)
  })

  it('leaves projects without a snapshot out of plan vs actual', () => {
    const rows = demoInput()
    rows[0] = { ...rows[0], plan: null, tasks: null, overdue: null }
    expect(computeKpis(rows).planVsActual.projectsWithoutSnapshot).toBe(1)
    expect(computeKpis(rows).planVsActual.plan).toBe(dashboardPlanActual(PROJECTS.slice(1)).plan)
  })

  it('averages plan and actual plainly when no project has task counts', () => {
    const rows = demoInput().slice(0, 2).map(r => ({ ...r, tasks: null, overdue: null }))
    expect(computeKpis(rows).planVsActual).toMatchObject({ plan: Math.round((48 + 62) / 2), actual: 45 })
  })

  it('breaks hotspot ties by name', () => {
    const rows = demoInput().slice(0, 3).map(r => ({ ...r, overdue: 5 }))
    expect(computeKpis(rows).overdue.hotspots.map(h => h.name)).toEqual(['Core Banking Migration', 'CRM Revamp Phase 2'])
  })
})

describe.skipIf(!testDatabaseUrl)('loadPortfolioKpis', () => {
  let handle: Awaited<ReturnType<typeof demoDatabase>>
  beforeAll(async () => {
    handle = await demoDatabase()
  })
  afterAll(async () => {
    await handle?.pool.end()
  })
  const load = (input: Record<string, string> = {}) => loadPortfolioKpis(handle.db, portfolioFilters.parse(input), { today: TODAY })

  it('matches the dashboard for the whole portfolio', async () => {
    const { data, meta } = await load()
    const f = taskFigures(PROJECTS)
    expect(meta).toEqual({ asOf: TODAY, comparedWith: '2026-11-29', filtered: false })
    expect(data.tasks).toEqual({ total: f.tasks, done: f.done, donePct: f.donePct, delta: null })
    expect(data.overdue.hotspots.map(h => h.code)).toEqual(['CBM-01', 'DWH-08'])
    expect(data.planVsActual).toMatchObject(dashboardPlanActual(PROJECTS))
    expect(data.manpower).toBeNull()
  })

  it('covers the same projects as the list filters', async () => {
    const { data, meta } = await load({ category: 'before-order' })
    expect(meta.filtered).toBe(true)
    expect(data.projects.total).toBe(2)
    expect(data.tasks.total).toBe(96 + 233)
    expect((await load({ q: 'siti' })).data.tasks.total).toBe(386)
  })

  it('gives no delta when no snapshot was taken since the week before', async () => {
    // 6 Dec compares with 29 Nov, and both read the 26 Nov snapshot.
    const { data } = await load()
    expect(data.tasks.delta).toBeNull()
    expect(data.overdue.delta).toBeNull()
  })

  it('computes week-over-week deltas once last week was recorded', async () => {
    // The demo history has no task counts; record them for 26 Nov minus 10 and 1.
    await handle.db.execute(sql`
      update project_progress_snapshots s set tasks_total = c.tasks_total - 10, tasks_overdue = greatest(c.tasks_overdue - 1, 0)
      from project_progress_snapshots c
      where s.project_id = c.project_id and s.snapshot_date = '2026-11-19' and c.snapshot_date = '2026-11-26'`)
    const { data } = await load({ asOf: '2026-11-26' })
    expect(data.tasks.delta).toBe(70)
    expect(data.overdue.delta).toBe(7)
  })
})
