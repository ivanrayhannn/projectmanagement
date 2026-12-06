import { eq } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { projects } from '../../../../../db/schema'
import { demoDatabase, testDatabaseUrl } from '../../../../../test/database'

const get = async (id: string) => {
  const { GET } = await import('./route')
  const response = await GET(new Request(`http://localhost/api/projects/${id}/functions`), { params: Promise.resolve({ id }) })
  return { status: response.status, body: await response.json() }
}

describe('GET /api/projects/{id}/functions: ids', () => {
  it('answers 404 for an id that is not a UUID', async () => {
    expect(await get('crm')).toEqual({ status: 404, body: { error: { code: 'not_found', message: 'No project with this id.' } } })
  })
})

describe.skipIf(!testDatabaseUrl)('GET /api/projects/{id}/functions', () => {
  let handle: Awaited<ReturnType<typeof demoDatabase>>
  beforeAll(async () => {
    handle = await demoDatabase()
    process.env.DATABASE_URL = testDatabaseUrl
  })
  afterAll(async () => {
    await handle?.pool.end()
  })

  it('answers 200 with the modules and functions', async () => {
    const [crm] = await handle.db.select({ id: projects.id }).from(projects).where(eq(projects.code, 'CRM-P2'))
    const { status, body } = await get(crm.id)
    expect(status).toBe(200)
    expect(body.data.project.code).toBe('CRM-P2')
    expect(body.data.modules.map((m: { name: string }) => m.name)).toEqual(['Lead Management', 'Opportunity & Quotation', 'Customer Service', 'Reporting & Integration'])
  })

  it('answers 404 for a project that does not exist', async () => {
    expect((await get('00000000-0000-4000-8000-000000000000')).status).toBe(404)
  })
})
