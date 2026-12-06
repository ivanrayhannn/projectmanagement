import { and, eq } from 'drizzle-orm'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { FUNCTIONS, MODULES } from '../../../src/data/functions.js'
import { TEAM } from '../../../src/data/team.js'
import { validateBulkEdit } from '../../../src/lib/functionRules.js'
import { progressImpact as screenImpact } from '../../../src/lib/functionTree.js'
import { seedDemoPortfolio } from '../../db/demoPortfolio'
import { functions, projects, tasks, users } from '../../db/schema'
import { demoDatabase, testDatabaseUrl } from '../../test/database'
import { bulkUpdateBody, bulkUpdateFunctions, planBulkUpdate, progressImpact, type BulkSet } from './bulkUpdate'
import { loadFunctionContext } from './functionContext'

describe('bulkUpdateBody', () => {
  it('needs at least one function, each once, and at least one value', () => {
    const id = '00000000-0000-4000-8000-000000000001'
    expect(bulkUpdateBody.safeParse({ ids: [id], set: { status: 'done' } }).success).toBe(true)
    const message = (input: unknown) => bulkUpdateBody.safeParse(input).error?.issues[0].message
    expect(message({ ids: [], set: { status: 'done' } })).toBe('Select at least one function.')
    expect(message({ ids: [id, id], set: { status: 'done' } })).toBe('Each function once.')
    expect(message({ ids: [id], set: {} })).toBe('Choose at least one value to change.')
  })
})

describe.skipIf(!testDatabaseUrl)('bulk edit (demo portfolio)', () => {
  let handle: Awaited<ReturnType<typeof demoDatabase>>
  let crm: string
  const fn = async (code: string) => (await handle.db.select().from(functions).where(and(eq(functions.projectId, crm), eq(functions.functionCode, code))))[0]
  const crmScreen = FUNCTIONS.filter(f => f.projectId === 'crm')
  const screenParents = new Set(crmScreen.map(f => f.parentId).filter(Boolean))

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

  const cases: [string, BulkSet][] = [
    ['done', { status: 'done' }],
    ['not started', { status: 'not-started' }],
    ['a progress', { progress: 50 }],
    ['100% while in progress', { status: 'in-progress', progress: 100 }],
    ['done below 100', { status: 'done', progress: 80 }],
    ['type and complexity', { type: 'Report', complexity: 'High' }],
    ['a type that does not exist', { type: 'Widget' }],
  ]
  for (const [label, set] of cases) {
    it(`checks every CRM function as the screen does: ${label}`, async () => {
      const ctx = await loadFunctionContext(handle.db, crm)
      const rows = planBulkUpdate(ctx.functions, set, { all: ctx.functions, picExists: true })
      const values = Object.fromEntries(Object.entries(set).map(([k, v]) => [k, String(v)]))
      const screen = validateBulkEdit(values, { targets: crmScreen, functions: FUNCTIONS, parentIds: screenParents })
      const byCode = (list: { code: string; patch: object; changed: boolean; errors: string[] }[]) =>
        // The screen also fills a would-be patch on rows with errors; the server leaves it empty.
        Object.fromEntries(list.map(r => [r.code, { patch: r.errors.length ? {} : r.patch, changed: r.changed, errors: r.errors }]))
      expect(byCode(rows)).toEqual(byCode(screen.rows.map((r: { fn: { code: string }; patch: object; changed: boolean; errors: string[] }) => ({ ...r, code: r.fn.code }))))

      if (rows.some(r => r.errors.length)) return
      const impact = progressImpact(ctx, rows)
      const patches = screen.rows.filter((r: { changed: boolean }) => r.changed).map((r: { fn: { id: string }; patch: object }) => ({ id: r.fn.id, patch: r.patch }))
      const expected = screenImpact(MODULES, FUNCTIONS, 'crm', patches)
      expect(impact.project).toEqual(expected.project)
      const view = (nodes: { kind: string; name: string; before: number; after: number }[]) => nodes.map(n => `${n.kind} ${n.name} ${n.before}>${n.after}`).sort()
      expect(view(impact.nodes)).toEqual(view(expected.nodes))
    })
  }

  it('sets a PIC by user id, and refuses one that is not an active user', async () => {
    const ctx = await loadFunctionContext(handle.db, crm)
    const [ardy] = await handle.db.select({ id: users.id }).from(users).where(eq(users.name, 'Ardy Saputra'))
    const rows = planBulkUpdate(ctx.functions.slice(0, 2), { pic: ardy.id }, { all: ctx.functions, picExists: true })
    expect(rows.every(r => r.changed && r.patch.pic === ardy.id)).toBe(true)
    const refused = planBulkUpdate(ctx.functions.slice(0, 1), { pic: ardy.id }, { all: ctx.functions, picExists: false })
    expect(refused[0].errors).toEqual(['Choose a PIC from the team.'])
    expect(TEAM.some(m => m.name === 'Ardy Saputra')).toBe(true)
  })

  it('saves all the changes and rolls the project up', async () => {
    const ids = [(await fn('CRM-LD-01.2')).id, (await fn('CRM-LD-01.3')).id, (await fn('CRM-LD-01')).id]
    const result = await bulkUpdateFunctions(handle.db, crm, ids, { status: 'done' })
    expect(result.kind).toBe('ok')
    if (result.kind !== 'ok') return
    expect(result.counts).toEqual({ changed: 2, skipped: 1, errors: 0 })
    expect(result.applied).toBe(true)
    expect(await fn('CRM-LD-01.3')).toMatchObject({ status: 'done', progressPercent: 100 })
    expect(await fn('CRM-LD-01')).toMatchObject({ status: 'done', progressPercent: 100 })
  })

  it('previews without saving', async () => {
    const id = (await fn('CRM-LD-01.3')).id
    const result = await bulkUpdateFunctions(handle.db, crm, [id], { status: 'done' }, { dryRun: true })
    expect(result.kind === 'ok' && result.applied).toBe(false)
    expect(result.kind === 'ok' && result.impact.nodes.map(n => n.name)).toEqual(['Lead Management', 'Lead capture'])
    expect(await fn('CRM-LD-01.3')).toMatchObject({ status: 'not-started', progressPercent: 0 })
  })

  it('saves nothing when one function cannot take the values', async () => {
    const lead = await fn('CRM-LD-02')
    await handle.db.insert(tasks).values({ code: 'TSK-960', projectId: crm, functionId: lead.id, title: 'Scoring', estimateHours: 8, progressPercent: 85 })
    const other = await fn('CRM-LD-03')
    const result = await bulkUpdateFunctions(handle.db, crm, [lead.id, (await fn('CRM-LD-01.3')).id, other.id], { status: 'done' })
    expect(result.kind).toBe('invalid')
    expect(result.kind === 'invalid' && result.rows.find(r => r.code === 'CRM-LD-02')!.errors).toEqual(['A Done function is 100%. Set 100 or change the status.'])
    expect(await fn('CRM-LD-01.3')).toMatchObject({ status: 'not-started' })
  })

  it('names the ids that are not functions of the project', async () => {
    const [core] = await handle.db.select({ id: projects.id }).from(projects).where(eq(projects.code, 'CBM-01'))
    const crmFn = (await fn('CRM-LD-02')).id
    expect(await bulkUpdateFunctions(handle.db, core.id, [crmFn], { type: 'Report' })).toEqual({ kind: 'not_found', missing: [crmFn] })
    expect(await bulkUpdateFunctions(handle.db, '00000000-0000-4000-8000-000000000000', [crmFn], { type: 'Report' })).toEqual({ kind: 'not_found', missing: null })
  })
})
