import { and, eq } from 'drizzle-orm'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { FUNCTIONS, MODULES } from '../../../src/data/functions.js'
import { PROJECTS } from '../../../src/data/portfolio.js'
import { readFunctionSheet as screenReadSheet, SAMPLE_SHEET, summarizeImport as screenSummarize } from '../../../src/lib/functionImport.js'
import { buildFunctionExport } from '../../../src/lib/functionWorkbook.js'
import { seedDemoPortfolio } from '../../db/demoPortfolio'
import { functions, modules, projects, tasks } from '../../db/schema'
import { readWorkbook } from '../../lib/xlsx'
import { demoDatabase, testDatabaseUrl } from '../../test/database'
import { loadFunctionContext } from './functionContext'
import { applyImport, findFunctionSheet, previewImport, readFunctionSheet, type SheetRow } from './functionImport'

const sheet = (rows: (string | number)[][]): SheetRow[] => readFunctionSheet(rows)!.rows
const HEADER = ['Module', 'Code', 'Function name', 'Parent code', 'Type', 'Complexity', 'Man-days', 'PIC', 'Status', 'Progress %']

describe('readFunctionSheet', () => {
  it('finds the header row and the data rows like the import screen', () => {
    expect(readFunctionSheet(SAMPLE_SHEET)).toEqual(screenReadSheet(SAMPLE_SHEET))
  })

  it('needs Code and two more known headers in the top 10 rows', () => {
    expect(readFunctionSheet([['Name', 'Type', 'PIC']])).toBeNull()
    expect(readFunctionSheet([...Array(10).fill(['']), HEADER])).toBeNull()
    expect(readFunctionSheet([['Function name *', 'Code *', 'Module *'], ['A', 'X-01', 'M']])!.rows).toEqual([{ line: 2, values: { name: 'A', code: 'X-01', module: 'M' } }])
  })
})

describe.skipIf(!testDatabaseUrl)('Function List import (demo portfolio)', () => {
  let handle: Awaited<ReturnType<typeof demoDatabase>>
  let crm: string
  const fn = async (code: string) => (await handle.db.select().from(functions).where(and(eq(functions.projectId, crm), eq(functions.functionCode, code))))[0]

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

  it('judges every sample row as the import screen does', async () => {
    const rows = sheet(SAMPLE_SHEET)
    const server = (await previewImport(handle.db, crm, rows))!
    const screen = screenSummarize(screenReadSheet(SAMPLE_SHEET)!.rows, { projectId: 'crm', modules: MODULES, functions: FUNCTIONS })
    const view = (r: { line: number; code: string; name: string; moduleName: string; parentCode: string | null; action: string; errors: string[] }) =>
      ({ line: r.line, code: r.code, name: r.name, moduleName: r.moduleName, parentCode: r.parentCode, action: r.action, errors: r.errors })
    expect(server.rows.map(view)).toEqual(screen.rows.map(view))
    expect(server.counts).toEqual(screen.counts)
    expect(server.newModules).toEqual(['Marketing Campaign'])
  })

  it('reads its own export back as unchanged', async () => {
    const project = PROJECTS.find(p => p.id === 'crm')!
    const bytes = buildFunctionExport({ project, modules: MODULES, functions: FUNCTIONS, today: '2026-12-06' })
    const found = findFunctionSheet(readWorkbook(bytes))!
    const summary = (await previewImport(handle.db, crm, found.rows))!
    expect(summary.counts).toEqual({ new: 0, update: 0, unchanged: FUNCTIONS.filter(f => f.projectId === 'crm').length, error: 0 })
  })

  it('saves the valid rows, creates the new module last and rolls the project up; a second run changes nothing', async () => {
    const result = (await applyImport(handle.db, crm, sheet(SAMPLE_SHEET)))!
    expect(result.applied).toEqual({ new: 4, update: 1, modules: 1 })

    const mods = await handle.db.select().from(modules).where(eq(modules.projectId, crm))
    expect(mods.find(m => m.name === 'Marketing Campaign')!.orderIndex).toBe(5)
    expect(await fn('CRM-LD-02')).toMatchObject({ estimateMandays: 7, progressPercent: 90, status: 'in-review' })
    const child = await fn('CRM-OP-02.4')
    const parent = await fn('CRM-OP-02')
    expect(child).toMatchObject({ parentFunctionId: parent.id, moduleId: parent.moduleId, estimateMandays: 5, status: 'not-started' })
    // The parent now weighs its new sub-function too: (4 x 100 + 6 x 30 + 2 x 0 + 5 x 0) / 17.
    expect(parent.progressPercent).toBe(34)
    expect(await fn('CRM-CS-04')).toBeUndefined()

    const again = (await applyImport(handle.db, crm, sheet(SAMPLE_SHEET)))!
    expect(again.applied).toEqual({ new: 0, update: 0, modules: 0 })
    expect(again.counts).toMatchObject({ unchanged: 6, error: 2 })
  })

  it('keeps sub-functions one level deep, in their parent module, and under a parent that can be saved', async () => {
    const rows = sheet([
      HEADER,
      ['Lead Management', 'CRM-LD-01.9', 'Too deep', 'CRM-LD-01.1', 'Screen', 'Low', 1, 'Ilham', 'Not started', 0],
      ['Customer Service', 'CRM-LD-01.8', 'Wrong module', 'CRM-LD-01', 'Screen', 'Low', 1, 'Ilham', 'Not started', 0],
      ['Lead Management', 'CRM-LD-03', 'Lead assignment rules', 'CRM-LD-02', 'Batch', 'Medium', 4, 'Bayu', 'Done', 100],
      ['New Module', 'CRM-NM-01', 'Broken parent', '', 'Widget', 'Low', '', 'Ilham', '', ''],
      ['', 'CRM-NM-01.1', 'Child of broken', 'CRM-NM-01', 'Screen', 'Low', 1, 'Ilham', 'Not started', 0],
    ])
    const summary = (await previewImport(handle.db, crm, rows))!
    expect(summary.rows.map(r => r.errors)).toEqual([
      ['CRM-LD-01.1 is itself a sub-function. Sub-functions go one level deep.'],
      ["A sub-function sits in its parent's module (Lead Management)."],
      [],
      // A parent (the next row points at it): its man-days are rolled up, so the blank cell is fine.
      ['Type “Widget” is not Screen, Report, Batch or Interface.'],
      ['Parent CRM-NM-01 has errors (line 5).'],
    ])
    expect(summary.rows[2].action).toBe('update')
    expect(summary.newModules).toEqual([])
  })

  it('refuses a parent row becoming a sub-function and a first name shared by two people', async () => {
    await handle.db.execute(`insert into users (name, email) values ('Bayu Santoso', 'bayu.santoso@example.com')`)
    const summary = (await previewImport(handle.db, crm, sheet([
      HEADER,
      ['Lead Management', 'CRM-LD-01', 'Lead capture', 'CRM-LD-02', 'Screen', 'Medium', '', 'Ilham', '', ''],
      ['Lead Management', 'CRM-LD-03', 'Lead assignment rules', '', 'Batch', 'Medium', 4, 'Bayu', 'Done', 100],
      ['Lead Management', 'CRM-LD-03', 'Lead assignment rules', '', 'Batch', 'Medium', 4, 'bayu.prakoso@example.com', 'Done', 100],
    ])))!
    expect(summary.rows[0].errors).toEqual(['CRM-LD-01 has sub-functions, so it cannot be a sub-function itself.'])
    expect(summary.rows[1].errors).toEqual(['PIC “Bayu” matches more than one person. Use the full name or e-mail.'])
    expect(summary.rows[2].errors).toEqual(['Code CRM-LD-03 appears twice in the file (line 3).'])
  })

  it('leaves the progress of a function with tasks to its tasks', async () => {
    const lead = await fn('CRM-LD-02')
    await handle.db.insert(tasks).values({ code: 'TSK-950', projectId: crm, functionId: lead.id, title: 'Scoring', estimateHours: 8, progressPercent: 85 })
    const ctx = await loadFunctionContext(handle.db, crm)
    expect(ctx.functions.find(f => f.code === 'CRM-LD-02')!.hasTasks).toBe(true)
    const row = (progress: number) => sheet([HEADER, ['Lead Management', 'CRM-LD-02', 'Lead scoring & qualification', '', 'Screen', 'High', 6, 'Jundi', 'In review', progress]])
    expect((await previewImport(handle.db, crm, row(85)))!.rows[0]).toMatchObject({ action: 'unchanged', errors: [] })
    expect((await previewImport(handle.db, crm, row(95)))!.rows[0].errors).toEqual(['Follows its tasks. Update their progress instead.'])
  })
})
