import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { PROJECTS } from '../../../src/data/portfolio.js'
import { demoDatabase, testDatabaseUrl } from '../../test/database'
import { filterOptions, loadFilterOptions } from './filterOptions'
import { portfolioFilters } from './projectQuery'

describe('filterOptions', () => {
  it('lists every category and status, also at 0', () => {
    const options = filterOptions([{ value: 'cr', count: 2 }], [{ value: 'delayed', count: 2 }], [])
    expect(options.categories).toEqual([
      { value: 'all', count: 2 },
      { value: 'after-order', count: 0 },
      { value: 'before-order', count: 0 },
      { value: 'cr', count: 2 },
    ])
    expect(options.statuses.map(s => s.count)).toEqual([0, 0, 2, 0])
  })

  it('has nothing to count in an empty portfolio', () => {
    const options = filterOptions([], [], [])
    expect(options.categories[0]).toEqual({ value: 'all', count: 0 })
    expect(options.pics).toEqual([])
  })
})

describe.skipIf(!testDatabaseUrl)('loadFilterOptions (demo portfolio)', () => {
  let handle: Awaited<ReturnType<typeof demoDatabase>>
  beforeAll(async () => {
    handle = await demoDatabase()
  })
  afterAll(async () => {
    await handle?.pool.end()
  })

  it('counts the same projects as the dashboard category tabs', async () => {
    const { data } = await loadFilterOptions(handle.db)
    expect(data.categories).toEqual([
      { value: 'all', count: PROJECTS.length },
      ...['after-order', 'before-order', 'cr'].map(value => ({ value, count: PROJECTS.filter(p => p.category === value).length })),
    ])
    for (const { value, count } of data.statuses) expect(count).toBe(PROJECTS.filter(p => p.status === value).length)
  })

  it('lists the dashboard owners in the same order, with ids the filters accept', async () => {
    const { data } = await loadFilterOptions(handle.db)
    const owners = [...new Set(PROJECTS.map(p => p.pic))].sort((a, b) => a.localeCompare(b))
    expect(data.pics.map(p => p.name)).toEqual(owners)
    expect(data.pics.every(p => p.count === PROJECTS.filter(x => x.pic === p.name).length)).toBe(true)
    for (const pic of data.pics) expect(portfolioFilters.safeParse({ pic: pic.id }).success).toBe(true)
  })
})
