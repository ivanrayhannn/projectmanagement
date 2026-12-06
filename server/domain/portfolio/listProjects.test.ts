import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { FUNCTIONS, MODULES } from '../../../src/data/functions.js'
import { PROJECTS } from '../../../src/data/portfolio.js'
import { STATUS_RANK } from '../../../src/data/status.js'
import { buildFunctionTree } from '../../../src/lib/functionTree.js'
import { demoDatabase, testDatabaseUrl } from '../../test/database'
import { listPortfolioProjects } from './listProjects'
import { projectListQuery } from './projectQuery'

// The demo snapshots end on 26 Nov 2026; "today" is later, so the latest one is read.
const TODAY = '2026-12-06'
const query = (input: Record<string, string | number> = {}) => projectListQuery.parse(input)

// The dashboard's own sort (src/pages/portfolio-dashboard/PortfolioDashboard.jsx), to check the API orders rows the same way.
type Demo = (typeof PROJECTS)[number]
const SORT: Record<string, (a: Demo, b: Demo) => number> = {
  name: (a, b) => a.name.localeCompare(b.name),
  status: (a, b) => STATUS_RANK[a.status as keyof typeof STATUS_RANK] - STATUS_RANK[b.status as keyof typeof STATUS_RANK],
  progress: (a, b) => a.actual - b.actual || (a.actual - a.plan) - (b.actual - b.plan),
  target: (a, b) => a.target.localeCompare(b.target),
  overdue: (a, b) => a.overdue - b.overdue,
}
const dashboardOrder = (key: string, dir: 'asc' | 'desc') =>
  [...PROJECTS].sort((a, b) => SORT[key](a, b) * (dir === 'asc' ? 1 : -1) || SORT.target(a, b) || SORT.name(a, b)).map(p => p.code)

describe.skipIf(!testDatabaseUrl)('listPortfolioProjects', () => {
  let handle: Awaited<ReturnType<typeof demoDatabase>>
  beforeAll(async () => {
    handle = await demoDatabase()
  })
  afterAll(async () => {
    await handle?.pool.end()
  })
  const list = (input?: Record<string, string | number>) => listPortfolioProjects(handle.db, query(input), { today: TODAY })

  it('returns every project with the figures of its latest snapshot', async () => {
    const { data, meta } = await list()
    expect(meta).toEqual({ total: 7, limit: 50, offset: 0, asOf: TODAY, sort: 'status-asc' })
    const crm = data.find(p => p.code === 'CRM-P2')!
    expect(crm).toMatchObject({
      name: 'CRM Revamp Phase 2',
      methodology: 'Agile',
      category: 'after-order',
      status: 'at-risk',
      pic: { name: 'Rangga Aditama' },
      startDate: '2026-06-01',
      targetGoLive: '2027-01-29',
      plan: 48,
      actual: 41,
      gap: -7,
      tasks: 214,
      overdue: 12,
      snapshotDate: '2026-11-26',
    })
    expect(crm.recovery.map(r => r.order)).toEqual([1, 2, 3])
    expect(crm.recovery[0].action).toMatch(/vendor sandbox/)
  })

  it('matches the figures of the prototype for every project', async () => {
    const { data } = await list()
    for (const p of PROJECTS) {
      expect(data.find(d => d.code === p.code)).toMatchObject({ plan: p.plan, actual: p.actual, tasks: p.tasks, overdue: p.overdue, status: p.status })
    }
  })

  for (const key of ['status', 'name', 'progress', 'target', 'overdue']) {
    for (const dir of ['asc', 'desc'] as const) {
      it(`sorts ${key}-${dir} like the dashboard table`, async () => {
        const { data } = await list({ sort: `${key}-${dir}` })
        expect(data.map(p => p.code)).toEqual(dashboardOrder(key, dir))
      })
    }
  }

  it('filters by category and status together', async () => {
    const { data, meta } = await list({ category: 'before-order', status: 'at-risk' })
    expect(data.map(p => p.code).sort()).toEqual(['DWH-08', 'EDI-05'])
    expect(meta.total).toBe(2)
  })

  it('searches the name, the code and the PIC', async () => {
    expect((await list({ q: 'warehouse' })).data.map(p => p.code)).toEqual(['DWH-08'])
    expect((await list({ q: 'sec-11' })).data.map(p => p.code)).toEqual(['SEC-11'])
    expect((await list({ q: 'siti' })).data.map(p => p.code)).toEqual(['CBM-01'])
  })

  it('matches LIKE wildcards literally', async () => {
    expect((await list({ q: '%' })).data).toEqual([])
    expect((await list({ q: '_' })).data).toEqual([])
  })

  it('filters by PIC id', async () => {
    const all = await list()
    const bayu = all.data.find(p => p.pic.name === 'Bayu Prakoso')!.pic.id
    expect((await list({ pic: bayu })).data.map(p => p.code)).toEqual(['HRM-02'])
  })

  it('pages with a stable total', async () => {
    const page = await list({ sort: 'name-asc', limit: 2, offset: 2 })
    expect(page.data.map(p => p.code)).toEqual(dashboardOrder('name', 'asc').slice(2, 4))
    expect(page.meta.total).toBe(7)
    const past = await list({ limit: 5, offset: 10 })
    expect(past.data).toEqual([])
    expect(past.meta.total).toBe(7)
  })

  it('reads the snapshot of an earlier date', async () => {
    const { data } = await list({ asOf: '2026-11-19' })
    expect(data.find(p => p.code === 'CRM-P2')).toMatchObject({ plan: 41, actual: 34, gap: -7, tasks: 0, overdue: 0, snapshotDate: '2026-11-19' })
  })

  it('falls back to the project progress before the first snapshot', async () => {
    const { data } = await list({ asOf: '2026-01-01' })
    // CRM has a Function List, so its stored progress is the list rolled up (PRD rule 1).
    const rolledUp = buildFunctionTree(MODULES, FUNCTIONS, 'crm').progress
    expect(data.find(p => p.code === 'CRM-P2')).toMatchObject({ plan: null, actual: rolledUp, gap: null, tasks: 0, overdue: 0, snapshotDate: null })
    // DWH has none, so it keeps the figure it was given.
    expect(data.find(p => p.code === 'DWH-08')!.actual).toBe(PROJECTS.find(p => p.code === 'DWH-08')!.actual)
  })

  it('returns an empty page when nothing matches', async () => {
    const { data, meta } = await list({ q: 'no such project' })
    expect(data).toEqual([])
    expect(meta.total).toBe(0)
  })
})
