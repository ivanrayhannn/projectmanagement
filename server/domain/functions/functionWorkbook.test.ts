import { strFromU8, unzipSync } from 'fflate'
import { eq } from 'drizzle-orm'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { FUNCTIONS, MODULES } from '../../../src/data/functions.js'
import { PROJECTS } from '../../../src/data/portfolio.js'
import { buildFunctionExport as screenExport, buildFunctionTemplate as screenTemplate } from '../../../src/lib/functionWorkbook.js'
import { seedDemoPortfolio } from '../../db/demoPortfolio'
import { projects, users } from '../../db/schema'
import { readWorkbook } from '../../lib/xlsx'
import { demoDatabase, testDatabaseUrl } from '../../test/database'
import { findFunctionSheet, previewImport } from './functionImport'
import { buildFunctionExport, buildFunctionTemplate } from './functionWorkbook'

const TODAY = '2026-12-06'
const sheetXml = (bytes: Uint8Array) => strFromU8(unzipSync(bytes)['xl/worksheets/sheet1.xml'])
// Instruction rows whose wording the server changed (PICs come from the database; deeper rules).
const SERVER_WORDING = ['Parent code', 'PIC', 'Progress %']

describe.skipIf(!testDatabaseUrl)('Function List workbooks (demo portfolio)', () => {
  let handle: Awaited<ReturnType<typeof demoDatabase>>
  let crm: string
  beforeAll(async () => {
    handle = await demoDatabase()
  })
  beforeEach(async () => {
    await seedDemoPortfolio(handle.db, { reset: true })
    crm = (await handle.db.select({ id: projects.id }).from(projects).where(eq(projects.code, 'CRM-P2')))[0].id
  })
  afterAll(async () => {
    await handle?.pool.end()
  })

  it('exports the same Function List sheet as the screen, cell for cell', async () => {
    const file = (await buildFunctionExport(handle.db, crm, { today: TODAY }))!
    expect(file.fileName).toBe(`CRM-P2-function-list-${TODAY}.xlsx`)
    const project = PROJECTS.find(p => p.id === 'crm')!
    const [server, serverHelp] = readWorkbook(file.bytes)
    const [screen, screenHelp] = readWorkbook(screenExport({ project, modules: MODULES, functions: FUNCTIONS, today: TODAY }))
    expect(server).toEqual(screen)
    const keep = (rows: (string | number)[][]) => rows.filter(r => !SERVER_WORDING.includes(String(r[0])))
    expect(keep(serverHelp.rows)).toEqual(keep(screenHelp.rows))
  })

  it('exports a file that imports back as unchanged', async () => {
    const file = (await buildFunctionExport(handle.db, crm, { today: TODAY }))!
    const summary = (await previewImport(handle.db, crm, findFunctionSheet(readWorkbook(file.bytes))!.rows))!
    expect(summary.counts).toEqual({ new: 0, update: 0, unchanged: 18, error: 0 })
  })

  it('answers null for a project that does not exist', async () => {
    expect(await buildFunctionExport(handle.db, '00000000-0000-4000-8000-000000000000')).toBeNull()
  })

  it('makes the template the screen offers, whose examples import cleanly', async () => {
    const file = await buildFunctionTemplate(handle.db)
    expect(file.fileName).toBe('DXHub-function-list-template.xlsx')
    expect(readWorkbook(file.bytes)[0]).toEqual(readWorkbook(screenTemplate())[0])
    const summary = (await previewImport(handle.db, crm, findFunctionSheet(readWorkbook(file.bytes))!.rows))!
    expect(summary.rows.map(r => [r.code, r.action, r.errors])).toEqual([
      ['CRM-LD-04', 'new', []],
      ['CRM-LD-05', 'new', []],
      ['CRM-LD-05.1', 'new', []],
    ])
  })

  it('lists the PICs in a dropdown while they fit, and only names the rule when they do not', async () => {
    const people = (await handle.db.select({ name: users.name }).from(users).orderBy(users.name)).map(u => u.name)
    const short = await buildFunctionTemplate(handle.db)
    expect(sheetXml(short.bytes)).toContain(`sqref="H4:H47"><formula1>"${people.join(',')}"`)
    expect(readWorkbook(short.bytes)[1].rows.find(r => r[0] === 'PIC')![1]).toContain(`People: ${people.join(', ')}.`)

    await handle.db.insert(users).values(Array.from({ length: 30 }, (_, i) => ({ name: `Vendor Engineer ${i + 1}`, email: `vendor.${i + 1}@example.com` })))
    const long = await buildFunctionTemplate(handle.db)
    expect(sheetXml(long.bytes)).not.toContain('sqref="H4:')
    expect(readWorkbook(long.bytes)[1].rows.find(r => r[0] === 'PIC')![1]).toBe('Full name or e-mail of a DX Hub user; a first name works when only one person has it.')
  })
})
