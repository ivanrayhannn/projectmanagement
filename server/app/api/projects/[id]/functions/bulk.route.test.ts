import { and, eq } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { seedDemoPortfolio } from '../../../../../db/demoPortfolio'
import { functions, projects } from '../../../../../db/schema'
import { demoDatabase, testDatabaseUrl } from '../../../../../test/database'

const UNKNOWN = '00000000-0000-4000-8000-000000000000'

async function patch(id: string, body: unknown, query = '') {
  const { PATCH } = await import('./route')
  const response = await PATCH(new Request(`http://localhost/api/projects/${id}/functions${query}`, { method: 'PATCH', body: JSON.stringify(body) }), { params: Promise.resolve({ id }) })
  return { status: response.status, body: await response.json() }
}

describe('PATCH /api/projects/{id}/functions: requests', () => {
  it('answers 400 for a body without values', async () => {
    const { status, body } = await patch(UNKNOWN, { ids: [UNKNOWN], set: {} })
    expect(status).toBe(400)
    expect(body.error.issues).toEqual([{ path: 'set', message: 'Choose at least one value to change.' }])
  })
})

describe.skipIf(!testDatabaseUrl)('PATCH /api/projects/{id}/functions', () => {
  let handle: Awaited<ReturnType<typeof demoDatabase>>
  let crm: string
  const idOf = async (code: string) => (await handle.db.select({ id: functions.id }).from(functions).where(and(eq(functions.projectId, crm), eq(functions.functionCode, code))))[0].id
  beforeAll(async () => {
    handle = await demoDatabase()
    await seedDemoPortfolio(handle.db, { reset: true })
    process.env.DATABASE_URL = testDatabaseUrl
    crm = (await handle.db.select({ id: projects.id }).from(projects).where(eq(projects.code, 'CRM-P2')))[0].id
  })
  afterAll(async () => {
    await handle?.pool.end()
  })

  it('previews with dryRun, then saves', async () => {
    const ids = [await idOf('CRM-LD-01.3'), await idOf('CRM-CS-03')]
    const preview = await patch(crm, { ids, set: { status: 'in-progress', progress: 20 } }, '?dryRun=true')
    expect(preview.status).toBe(200)
    expect(preview.body.data).toMatchObject({ counts: { changed: 2, skipped: 0, errors: 0 }, applied: false })
    expect(preview.body.data.impact.project.after).toBeGreaterThan(preview.body.data.impact.project.before)
    const saved = await patch(crm, { ids, set: { status: 'in-progress', progress: 20 } })
    expect(saved.body.data.applied).toBe(true)
  })

  it('answers 422 listing each function that cannot take the values', async () => {
    const { status, body } = await patch(crm, { ids: [await idOf('CRM-LD-03')], set: { status: 'not-started', progress: 30 } })
    expect(status).toBe(422)
    expect(body.error).toMatchObject({ code: 'invalid_rows', message: '1 of 1 functions can’t take these values. Nothing was saved.' })
    expect(body.error.rows[0]).toMatchObject({ code: 'CRM-LD-03', errors: ['Not started means 0%. Set 0 or change the status to In progress.'] })
  })

  it('answers 404 for an unknown project or functions of another project', async () => {
    expect((await patch(UNKNOWN, { ids: [UNKNOWN], set: { type: 'Report' } })).body.error.message).toBe('No project with this id.')
    const other = await patch(crm, { ids: [UNKNOWN], set: { type: 'Report' } })
    expect(other).toEqual({ status: 404, body: { error: { code: 'not_found', message: 'Some functions are not in this project.', missing: [UNKNOWN] } } })
  })
})
