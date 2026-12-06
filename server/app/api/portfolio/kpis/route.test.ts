import { NextRequest } from 'next/server'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { demoDatabase, testDatabaseUrl } from '../../../../test/database'

const get = async (query = '') => {
  const { GET } = await import('./route')
  const response = await GET(new NextRequest(`http://localhost/api/portfolio/kpis${query}`))
  return { status: response.status, body: await response.json() }
}

describe('GET /api/portfolio/kpis: invalid queries', () => {
  it('answers 400 naming the parameter', async () => {
    const { status, body } = await get('?status=done')
    expect(status).toBe(400)
    expect(body.error.issues).toEqual([{ param: 'status', message: 'Use on-track, at-risk, delayed or closed.' }])
  })
})

describe.skipIf(!testDatabaseUrl)('GET /api/portfolio/kpis', () => {
  let handle: Awaited<ReturnType<typeof demoDatabase>>
  beforeAll(async () => {
    handle = await demoDatabase()
    process.env.DATABASE_URL = testDatabaseUrl
  })
  afterAll(async () => {
    await handle?.pool.end()
  })

  it('answers 200 with the four cards', async () => {
    const { status, body } = await get('?status=at-risk&asOf=2026-11-26')
    expect(status).toBe(200)
    expect(body.data.projects.total).toBe(3)
    expect(body.data.tasks.total).toBe(214 + 96 + 233)
    expect(body.data.manpower).toBeNull()
    expect(body.meta).toEqual({ asOf: '2026-11-26', comparedWith: '2026-11-19', filtered: true })
  })
})
