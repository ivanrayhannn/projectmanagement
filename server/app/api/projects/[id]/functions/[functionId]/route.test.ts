import { and, eq } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { functions, projects } from '../../../../../../db/schema'
import { demoDatabase, testDatabaseUrl } from '../../../../../../test/database'

const UNKNOWN = '00000000-0000-4000-8000-000000000000'

async function patch(id: string, functionId: string, body: string) {
  const { PATCH } = await import('./route')
  const response = await PATCH(new Request(`http://localhost/api/projects/${id}/functions/${functionId}`, { method: 'PATCH', body, headers: { 'content-type': 'application/json' } }), {
    params: Promise.resolve({ id, functionId }),
  })
  return { status: response.status, body: await response.json() }
}

describe('PATCH /api/projects/{id}/functions/{functionId}: requests', () => {
  it('answers 404 for ids that are not UUIDs', async () => {
    expect((await patch('crm', 'f-crm-01', '{}')).status).toBe(404)
  })

  it('answers 400 for a body that is not JSON', async () => {
    expect(await patch(UNKNOWN, UNKNOWN, 'name=x')).toEqual({ status: 400, body: { error: { code: 'invalid_body', message: 'Send the request body as JSON.', issues: [] } } })
  })

  it('answers 400 naming an unknown or mistyped field', async () => {
    const { status, body } = await patch(UNKNOWN, UNKNOWN, JSON.stringify({ moduleId: 'x', progress: '50' }))
    expect(status).toBe(400)
    expect(body.error.issues.map((i: { path: string }) => i.path).sort()).toEqual(['', 'progress'])
  })
})

describe.skipIf(!testDatabaseUrl)('PATCH /api/projects/{id}/functions/{functionId}', () => {
  let handle: Awaited<ReturnType<typeof demoDatabase>>
  let crm: string
  let lead: string
  beforeAll(async () => {
    handle = await demoDatabase()
    process.env.DATABASE_URL = testDatabaseUrl
    crm = (await handle.db.select({ id: projects.id }).from(projects).where(eq(projects.code, 'CRM-P2')))[0].id
    lead = (await handle.db.select({ id: functions.id }).from(functions).where(and(eq(functions.projectId, crm), eq(functions.functionCode, 'CRM-LD-02'))))[0].id
  })
  afterAll(async () => {
    await handle?.pool.end()
  })

  it('answers 200 with the saved function and the new rollup', async () => {
    const { status, body } = await patch(crm, lead, JSON.stringify({ status: 'done', progress: 100 }))
    expect(status).toBe(200)
    expect(body.data.function).toMatchObject({ code: 'CRM-LD-02', status: 'done', progress: 100 })
    expect(body.data.rollup.module).toHaveProperty('progress')
  })

  it('answers 422 with a message per field', async () => {
    expect(await patch(crm, lead, JSON.stringify({ status: 'done', progress: 90 }))).toEqual({
      status: 422,
      body: { error: { code: 'invalid_fields', message: 'Some values cannot be saved.', fields: { progress: 'A Done function is 100%. Set 100 or change the status.' } } },
    })
  })

  it('answers 404 for a function that does not exist', async () => {
    expect((await patch(crm, UNKNOWN, '{}')).status).toBe(404)
  })
})
