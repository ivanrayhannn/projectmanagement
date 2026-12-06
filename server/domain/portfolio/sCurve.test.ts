import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { PROJECTS, TODAY_INDEX } from '../../../src/data/portfolio.js'
import { actualSeries, planSeries } from '../../../src/pages/portfolio-dashboard/SCurve.jsx'
import { demoDatabase, testDatabaseUrl } from '../../test/database'
import { loadProjectSCurve, sCurveQuery } from './sCurve'

describe('S-curve query', () => {
  it('defaults to 10 weeks and checks the range', () => {
    expect(sCurveQuery.parse({})).toEqual({ weeks: 10 })
    expect(sCurveQuery.safeParse({ weeks: '0' }).success).toBe(false)
    expect(sCurveQuery.safeParse({ weeks: '53' }).success).toBe(false)
    expect(sCurveQuery.safeParse({ weeks: '2.5' }).success).toBe(false)
    expect(sCurveQuery.safeParse({ asOf: '26/11/2026' }).success).toBe(false)
  })
})

describe.skipIf(!testDatabaseUrl)('loadProjectSCurve', () => {
  let handle: Awaited<ReturnType<typeof demoDatabase>>
  const ids = new Map<string, string>()
  beforeAll(async () => {
    handle = await demoDatabase()
    const rows = await handle.db.execute<{ id: string; code: string }>(`select id, code from projects`)
    rows.rows.forEach(r => ids.set(r.code, r.id))
  })
  afterAll(async () => {
    await handle?.pool.end()
  })
  const load = (code: string, query: Record<string, string> = {}, today = '2026-12-06') =>
    loadProjectSCurve(handle.db, ids.get(code)!, sCurveQuery.parse(query), { today })

  it('draws the same plan and actual curves as the dashboard for every project', async () => {
    for (const p of PROJECTS) {
      const curve = await load(p.code, { weeks: String(TODAY_INDEX + 1), asOf: '2026-11-26' })
      expect(curve!.data.points.map(pt => pt.plan)).toEqual(planSeries(p.plan).slice(0, TODAY_INDEX + 1))
      expect(curve!.data.points.map(pt => pt.actual)).toEqual(actualSeries(p.scurve, p.actual))
    }
  })

  it('labels each point with its ISO week and seven-day window, oldest first', async () => {
    const curve = await load('CRM-P2', { weeks: '2', asOf: '2026-11-26' })
    expect(curve!.meta).toEqual({ asOf: '2026-11-26', weeks: 2 })
    expect(curve!.data.project).toMatchObject({ code: 'CRM-P2', name: 'CRM Revamp Phase 2' })
    expect(curve!.data.points).toEqual([
      { week: '2026-W47', from: '2026-11-13', to: '2026-11-19', plan: 41, actual: 34, snapshotDate: '2026-11-19' },
      { week: '2026-W48', from: '2026-11-20', to: '2026-11-26', plan: 48, actual: 41, snapshotDate: '2026-11-26' },
    ])
  })

  it('leaves a week without a snapshot empty instead of repeating the last one', async () => {
    // Today is 6 Dec: the window 30 Nov to 6 Dec has no snapshot yet.
    const points = (await load('CRM-P2', { weeks: '3' }))!.data.points
    expect(points.map(p => p.to)).toEqual(['2026-11-22', '2026-11-29', '2026-12-06'])
    expect(points.map(p => p.actual)).toEqual([34, 41, null])
    expect(points[2]).toMatchObject({ plan: null, snapshotDate: null })
  })

  it('returns only empty weeks before the first snapshot', async () => {
    const points = (await load('CRM-P2', { weeks: '4', asOf: '2026-01-31' }))!.data.points
    expect(points).toHaveLength(4)
    expect(points.every(p => p.plan === null && p.actual === null)).toBe(true)
  })

  it('returns null for a project that does not exist', async () => {
    expect(await loadProjectSCurve(handle.db, '00000000-0000-4000-8000-000000000000', sCurveQuery.parse({}))).toBeNull()
  })
})
