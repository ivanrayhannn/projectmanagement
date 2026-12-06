import { NextRequest } from 'next/server'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { demoDatabase, testDatabaseUrl } from '../../../../../../test/database'

const get = async (id: string, query = '') => {
  const { GET } = await import('./route')
  const response = await GET(new NextRequest(`http://localhost/api/portfolio/projects/${id}/s-curve${query}`), { params: Promise.resolve({ id }) })
  return { status: response.status, body: await response.json() }
}

describe('GET /api/portfolio/projects/{id}/s-curve: invalid requests', () => {
  it('answers 404 for an id that is not a UUID', async () => {
    const { status, body } = await get('crm')
    expect(status).toBe(404)
    expect(body.error.code).toBe('not_found')
  })

  it('answers 400 naming the parameter', async () => {
    const { status, body } = await get('00000000-0000-4000-8000-000000000000', '?weeks=60')
    expect(status).toBe(400)
    expect(body.error.issues).toEqual([{ param: 'weeks', message: 'Use 1 to 52 weeks.' }])
  })
})

describe.skipIf(!testDatabaseUrl)('GET /api/portfolio/projects/{id}/s-curve', () => {
  let handle: Awaited<ReturnType<typeof demoDatabase>>
  let crm: string
  beforeAll(async () => {
    handle = await demoDatabase()
    process.env.DATABASE_URL = testDatabaseUrl
    crm = (await handle.db.execute<{ id: string }>(`select id from projects where code = 'CRM-P2'`)).rows[0].id
  })
  afterAll(async () => {
    await handle?.pool.end()
  })

  it('answers 200 with weekly points', async () => {
    const { status, body } = await get(crm, '?weeks=8&asOf=2026-11-26')
    expect(status).toBe(200)
    expect(body.data.points).toHaveLength(8)
    expect(body.data.points.at(-1)).toMatchObject({ week: '2026-W48', plan: 48, actual: 41 })
  })

  it('answers 404 for an unknown project', async () => {
    expect((await get('00000000-0000-4000-8000-000000000000')).status).toBe(404)
  })
})
