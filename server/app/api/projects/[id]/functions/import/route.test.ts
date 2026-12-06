import { eq } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { SAMPLE_SHEET } from '../../../../../../../src/lib/functionImport.js'
import { buildXlsx } from '../../../../../../../src/lib/xlsx/write.js'
import { seedDemoPortfolio } from '../../../../../../db/demoPortfolio'
import { projects } from '../../../../../../db/schema'
import { demoDatabase, testDatabaseUrl } from '../../../../../../test/database'

const UNKNOWN = '00000000-0000-4000-8000-000000000000'
const workbook = (rows: (string | number)[][]) => buildXlsx([{ name: 'Function List', rows: rows.map(r => ({ cells: r.map(v => ({ v })) })) }])

async function post(id: string, body: FormData | string, query = '') {
  const { POST } = await import('./route')
  const response = await POST(new Request(`http://localhost/api/projects/${id}/functions/import${query}`, { method: 'POST', body }), { params: Promise.resolve({ id }) })
  return { status: response.status, body: await response.json() }
}
const form = (bytes: Uint8Array | string, name = 'functions.xlsx') => {
  const data = new FormData()
  data.set('file', new File([bytes as BlobPart], name))
  return data
}

describe('POST /api/projects/{id}/functions/import: files', () => {
  it('answers 404 for an id that is not a UUID', async () => {
    expect((await post('crm', form(workbook(SAMPLE_SHEET)))).status).toBe(404)
  })

  it('answers 400 without a file field', async () => {
    expect(await post(UNKNOWN, 'not a form')).toEqual({ status: 400, body: { error: { code: 'invalid_file', message: 'Send the workbook as multipart/form-data in the field "file".' } } })
  })

  it('answers 422 for a file that is not a workbook, or has no Function List sheet', async () => {
    expect((await post(UNKNOWN, form('a,b,c', 'list.csv'))).body.error.message).toBe('This file is not an Excel workbook (.xlsx). Old .xls files must be saved as .xlsx first.')
    const other = await post(UNKNOWN, form(workbook([['Name', 'Age']]), 'people.xlsx'))
    expect(other).toEqual({ status: 422, body: { error: { code: 'invalid_file', message: 'No sheet in people.xlsx has the Function List headers (Module, Code, Function name, …).' } } })
  })
})

describe.skipIf(!testDatabaseUrl)('POST /api/projects/{id}/functions/import', () => {
  let handle: Awaited<ReturnType<typeof demoDatabase>>
  let crm: string
  beforeAll(async () => {
    handle = await demoDatabase()
    await seedDemoPortfolio(handle.db, { reset: true })
    process.env.DATABASE_URL = testDatabaseUrl
    crm = (await handle.db.select({ id: projects.id }).from(projects).where(eq(projects.code, 'CRM-P2')))[0].id
  })
  afterAll(async () => {
    await handle?.pool.end()
  })

  it('previews with dryRun and saves nothing', async () => {
    const { status, body } = await post(crm, form(workbook(SAMPLE_SHEET)), '?dryRun=true')
    expect(status).toBe(200)
    expect(body.data.source).toEqual({ fileName: 'functions.xlsx', sheetName: 'Function List', rows: 8 })
    expect(body.data.counts).toEqual({ new: 4, update: 1, unchanged: 1, error: 2 })
    expect(body.data.applied).toBeNull()
    expect(body.data.rows[0]).not.toHaveProperty('plan')
    expect((await post(crm, form(workbook(SAMPLE_SHEET)), '?dryRun=1')).body.data.counts.new).toBe(4)
  })

  it('saves the valid rows without dryRun', async () => {
    const { status, body } = await post(crm, form(workbook(SAMPLE_SHEET)))
    expect(status).toBe(200)
    expect(body.data.applied).toEqual({ new: 4, update: 1, modules: 1 })
    expect(body.data.rows.filter((r: { action: string }) => r.action === 'error').map((r: { code: string }) => r.code)).toEqual(['CRM-CS-04', 'CRM-CS-05'])
  })

  it('answers 404 for a project that does not exist', async () => {
    expect((await post(UNKNOWN, form(workbook(SAMPLE_SHEET)))).status).toBe(404)
  })
})
