import { eq } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { seedDemoPortfolio } from '../../../../../../db/demoPortfolio'
import { projects } from '../../../../../../db/schema'
import { readWorkbook } from '../../../../../../lib/xlsx'
import { demoDatabase, testDatabaseUrl } from '../../../../../../test/database'

const get = async (id: string) => {
  const { GET } = await import('./route')
  return GET(new Request(`http://localhost/api/projects/${id}/functions/export`), { params: Promise.resolve({ id }) })
}

describe('GET /api/projects/{id}/functions/export: ids', () => {
  it('answers 404 for an id that is not a UUID', async () => {
    expect((await get('crm')).status).toBe(404)
  })
})

describe.skipIf(!testDatabaseUrl)('GET /api/projects/{id}/functions/export', () => {
  let handle: Awaited<ReturnType<typeof demoDatabase>>
  beforeAll(async () => {
    handle = await demoDatabase()
    await seedDemoPortfolio(handle.db, { reset: true })
    process.env.DATABASE_URL = testDatabaseUrl
  })
  afterAll(async () => {
    await handle?.pool.end()
  })

  it('answers the workbook as a download', async () => {
    const [crm] = await handle.db.select({ id: projects.id }).from(projects).where(eq(projects.code, 'CRM-P2'))
    const response = await get(crm.id)
    expect(response.status).toBe(200)
    expect(response.headers.get('content-type')).toBe('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
    expect(response.headers.get('content-disposition')).toMatch(/^attachment; filename="CRM-P2-function-list-\d{4}-\d{2}-\d{2}\.xlsx"$/)
    expect(response.headers.get('cache-control')).toBe('no-store')
    const [sheet] = readWorkbook(new Uint8Array(await response.arrayBuffer()))
    expect(sheet.rows[0][0]).toBe('Function List: CRM-P2 CRM Revamp Phase 2')
  })

  it('answers 404 for a project that does not exist', async () => {
    expect((await get('00000000-0000-4000-8000-000000000000')).status).toBe(404)
  })
})
