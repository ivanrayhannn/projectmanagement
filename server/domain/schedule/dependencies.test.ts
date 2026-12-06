import { describe, expect, it } from 'vitest'
import { datesKeepingLink, findLoop } from './dependencies'
import type { GanttRow } from './loadSchedule'
import { workCalendar } from './workCalendar'

describe('findLoop', () => {
  const items = [
    { id: 'a', name: 'Build', dependsOn: null },
    { id: 'b', name: 'Test', dependsOn: 'a' },
    { id: 'c', name: 'Sign-off', dependsOn: 'b' },
  ]
  it('names the loop from the item back to itself', () => {
    expect(findLoop(items, 'a', 'c')).toEqual(['Build', 'Sign-off', 'Test', 'Build'])
  })
  it('finds none when the chain does not come back', () => {
    expect(findLoop(items, 'c', 'a')).toBeNull()
    expect(findLoop([...items, { id: 'x', name: 'Old loop', dependsOn: 'y' }, { id: 'y', name: 'Old loop 2', dependsOn: 'x' }], 'a', 'x')).toBeNull()
  })
})

describe('datesKeepingLink', () => {
  // Mon 7 to Fri 18 Dec 2026, a holiday on Fri 25 Dec.
  const cal = workCalendar(['2026-12-25'])
  const row = (extra: Partial<GanttRow>) =>
    ({ isMilestone: false, state: 'planned', actual: { start: null, end: null }, current: { start: '2026-12-07', end: '2026-12-18', forecast: true }, ...extra }) as GanttRow
  const from = row({ current: { start: '2026-12-14', end: '2026-12-24', forecast: true } })

  it('FS: starts the next work day after the predecessor and keeps its length', () => {
    // 9 work days after the start (10 in all), skipping Christmas: Mon 28 Dec to Fri 8 Jan.
    expect(datesKeepingLink(row({}), from, 'FS', cal)).toEqual({ start: '2026-12-28', end: '2027-01-08' })
  })
  it('SS: starts with the predecessor; FF: finishes with it', () => {
    expect(datesKeepingLink(row({}), from, 'SS', cal)).toEqual({ start: '2026-12-14', end: '2026-12-28' })
    expect(datesKeepingLink(row({}), from, 'FF', cal)).toEqual({ start: '2026-12-11', end: '2026-12-24' })
  })
  it('a started item only moves its finish, so FS and SS have no proposal', () => {
    const started = row({ state: 'active', actual: { start: '2026-12-07', end: null } })
    expect(datesKeepingLink(started, from, 'FS', cal)).toBeNull()
    expect(datesKeepingLink(started, from, 'FF', cal)).toEqual({ start: '2026-12-07', end: '2026-12-24' })
    expect(datesKeepingLink(row({ state: 'done' }), from, 'FS', cal)).toBeNull()
  })
})
