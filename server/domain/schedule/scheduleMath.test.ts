import { describe, expect, it } from 'vitest'
import { SCHEDULE_ITEMS } from '../../../src/data/schedule.js'
import { buildSchedule as buildOnScreen } from '../../../src/lib/schedule.js'
import { buildSchedule, type ScheduleItem } from './scheduleMath'
import { workCalendar } from './workCalendar'

type DemoItem = ScheduleItem & { functionId: string | null; progress: number }
const items = (SCHEDULE_ITEMS as unknown as DemoItem[]).map(i => ({ ...i, durationDays: i.durationDays ?? null }))
// Any progress will do for linked items, as long as both sides get the same.
const progressOf = (i: DemoItem) => (i.functionId ? (i.id.charCodeAt(i.id.length - 1) * 7) % 101 : i.progress)

describe('buildSchedule matches the Master Schedule screen when there are no holidays', () => {
  for (const today of ['2026-06-10', '2026-11-26', '2027-01-25', '2027-03-15']) {
    it(`on ${today}`, () => {
      const server = buildSchedule(items, progressOf, today, workCalendar())
      const screen = buildOnScreen(items, progressOf, today)
      const pick = (r: { id: string; current: unknown; days: number; variance: number; state: string; float: number; critical: boolean; progress: number }) =>
        ({ id: r.id, current: r.current, days: r.days, variance: r.variance, state: r.state, float: r.float, critical: r.critical, progress: r.progress })
      expect(server.rows.map(pick)).toEqual(screen.rows.map(pick))
      expect(server.rows.map(r => r.conflict)).toEqual(screen.rows.map((r: { conflict: unknown }) => Boolean(r.conflict)))
      expect(server.links).toEqual(screen.links.map((l: { from: { id: string }; to: { id: string }; type: string; conflict: boolean; critical: boolean }) => ({ from: l.from.id, to: l.to.id, type: l.type, conflict: l.conflict, critical: l.critical })))
      expect(server.phases.map(({ items: children, ...p }) => ({ ...p, items: children.map(c => c.id) })))
        .toEqual((screen.phases as { children: { id: string }[] }[]).map(({ children, ...p }) => ({ ...p, items: children.map(c => c.id) })))
    })
  }
})

describe('buildSchedule on a calendar with holidays', () => {
  const item = (extra: Partial<ScheduleItem>): ScheduleItem => ({
    id: 'a', phase: 'SIT', name: 'SIT cycle', isMilestone: false, baselineStart: '2026-12-21', baselineEnd: '2026-12-24',
    actualStart: null, actualEnd: null, durationDays: null, dependsOn: null, dependencyType: null, ...extra,
  })

  it('pushes a forecast past a holiday and counts it out of the variance', () => {
    // Started two work days late on Wed 23 Dec: 4 days of work end on Mon 28 Dec, or Tue 29 with Christmas off.
    const started = [item({ actualStart: '2026-12-23' })]
    const plain = buildSchedule(started, () => 0, '2026-12-23', workCalendar()).rows[0]
    const holiday = buildSchedule(started, () => 0, '2026-12-23', workCalendar(['2026-12-25'])).rows[0]
    expect(plain.current.end).toBe('2026-12-28')
    expect(holiday.current.end).toBe('2026-12-29')
    expect(plain.days).toBe(4)
    expect(holiday.variance).toBe(2)
    expect(holiday.state).toBe('late')
  })

  it('moves a milestone to its predecessor’s forecast end and flags a broken FS link', () => {
    const rows = buildSchedule(
      [
        item({ actualStart: '2026-12-23' }),
        item({ id: 'm', name: 'SIT sign-off', isMilestone: true, baselineStart: '2026-12-24', baselineEnd: '2026-12-24', dependsOn: 'a', dependencyType: 'FS' }),
        item({ id: 'b', name: 'UAT', baselineStart: '2026-12-28', baselineEnd: '2026-12-31', dependsOn: 'a', dependencyType: 'FS' }),
      ],
      () => 0,
      '2026-12-23',
      workCalendar(['2026-12-25']),
    )
    const byId = new Map(rows.rows.map(r => [r.id, r]))
    expect(byId.get('m')!.current).toEqual({ start: '2026-12-29', end: '2026-12-29', forecast: true })
    expect(byId.get('b')!.conflict).toBe(true)
    expect(rows.links.find(l => l.to === 'b')).toMatchObject({ from: 'a', type: 'FS', conflict: true })
  })

  it('works out the critical path on data with a loop instead of recursing forever', () => {
    const rows = buildSchedule(
      [item({ dependsOn: 'b', dependencyType: 'FS' }), item({ id: 'b', name: 'UAT', baselineStart: '2026-12-28', baselineEnd: '2026-12-31', dependsOn: 'a', dependencyType: 'FS' })],
      () => 0,
      '2026-12-01',
      workCalendar(),
    ).rows
    expect(rows.map(r => typeof r.float)).toEqual(['number', 'number'])
  })

  it('returns no phases for an empty schedule', () => {
    expect(buildSchedule([], () => 0, '2026-11-26', workCalendar())).toEqual({ phases: [], rows: [], links: [] })
  })
})
