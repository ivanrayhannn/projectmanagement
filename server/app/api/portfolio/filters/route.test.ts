import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { demoDatabase, testDatabaseUrl } from '../../../../test/database'

describe.skipIf(!testDatabaseUrl)('GET /api/portfolio/filters', () => {
  let handle: Awaited<ReturnType<typeof demoDatabase>>
  beforeAll(async () => {
    handle = await demoDatabase()
    process.env.DATABASE_URL = testDatabaseUrl
  })
  afterAll(async () => {
    await handle?.pool.end()
  })

  it('answers 200 with categories, statuses and PICs', async () => {
    const { GET } = await import('./route')
    const response = await GET()
    const body = await response.json()
    expect(response.status).toBe(200)
    expect(response.headers.get('cache-control')).toBe('no-store')
    expect(body.data.categories[0]).toEqual({ value: 'all', count: 7 })
    expect(body.data.statuses).toHaveLength(4)
    expect(body.data.pics).toHaveLength(7)
  })
})
