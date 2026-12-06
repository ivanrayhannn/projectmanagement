import { NextRequest } from 'next/server'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { demoDatabase, testDatabaseUrl } from '../../../../test/database'

const get = async (query = '') => {
  const { GET } = await import('./route')
  const response = await GET(new NextRequest(`http://localhost/api/portfolio/projects${query}`))
  return { status: response.status, body: await response.json(), headers: response.headers }
}

describe('GET /api/portfolio/projects: invalid queries', () => {
  it('answers 400 with one issue per invalid parameter, before touching the database', async () => {
    const { status, body } = await get('?sort=budget-asc&limit=0')
    expect(status).toBe(400)
    expect(body.error.code).toBe('invalid_query')
    expect(body.error.issues.map((i: { param: string }) => i.param).sort()).toEqual(['limit', 'sort'])
  })
})

describe.skipIf(!testDatabaseUrl)('GET /api/portfolio/projects', () => {
  let handle: Awaited<ReturnType<typeof demoDatabase>>
  beforeAll(async () => {
    handle = await demoDatabase()
    process.env.DATABASE_URL = testDatabaseUrl
  })
  afterAll(async () => {
    await handle?.pool.end()
  })

  it('answers 200 with the list and no caching', async () => {
    const { status, body, headers } = await get('?status=at-risk&sort=progress-asc')
    expect(status).toBe(200)
    expect(headers.get('cache-control')).toBe('no-store')
    expect(body.data.map((p: { code: string }) => p.code)).toEqual(['EDI-05', 'DWH-08', 'CRM-P2'])
    expect(body.meta).toMatchObject({ total: 3, sort: 'progress-asc' })
  })
})
