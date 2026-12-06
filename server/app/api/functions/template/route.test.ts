import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { readWorkbook } from '../../../../lib/xlsx'
import { demoDatabase, testDatabaseUrl } from '../../../../test/database'

describe.skipIf(!testDatabaseUrl)('GET /api/functions/template', () => {
  let handle: Awaited<ReturnType<typeof demoDatabase>>
  beforeAll(async () => {
    handle = await demoDatabase()
    process.env.DATABASE_URL = testDatabaseUrl
  })
  afterAll(async () => {
    await handle?.pool.end()
  })

  it('answers the template as a download', async () => {
    const { GET } = await import('./route')
    const response = await GET()
    expect(response.status).toBe(200)
    expect(response.headers.get('content-disposition')).toBe('attachment; filename="DXHub-function-list-template.xlsx"')
    const sheets = readWorkbook(new Uint8Array(await response.arrayBuffer()))
    expect(sheets.map(s => s.name)).toEqual(['Function List', 'Instructions'])
  })
})
