import { and, eq } from 'drizzle-orm'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { FUNCTIONS, MODULES } from '../../../src/data/functions.js'
import { progressImpact } from '../../../src/lib/functionTree.js'
import { seedDemoPortfolio } from '../../db/demoPortfolio'
import { functions, modules, projects, users } from '../../db/schema'
import { demoDatabase, testDatabaseUrl } from '../../test/database'
import { updateFunction } from './updateFunction'

describe.skipIf(!testDatabaseUrl)('updateFunction (demo portfolio)', () => {
  let handle: Awaited<ReturnType<typeof demoDatabase>>
  let crm: string
  const fnByCode = async (code: string) => (await handle.db.select().from(functions).where(and(eq(functions.projectId, crm), eq(functions.functionCode, code))))[0]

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

  it('saves a sub-function and rolls its parent and module up as the screen does', async () => {
    const child = await fnByCode('CRM-LD-01.2')
    const result = await updateFunction(handle.db, crm, child.id, { status: 'in-review', progress: 100, mandays: 6 })
    expect(result.kind).toBe('ok')
    if (result.kind !== 'ok') return

    const screen = progressImpact(MODULES, FUNCTIONS, 'crm', [{ id: 'f-crm-01b', patch: { status: 'in-review', progress: 100, mandays: 6 } }])
    const expected = (id: string) => screen.nodes.find((n: { id: string }) => n.id === id)!.after
    expect(result.data.function).toMatchObject({ code: 'CRM-LD-01.2', status: 'in-review', progress: 100, mandays: 6 })
    expect(result.data.rollup.parentFunction).toMatchObject({ mandays: 13, progress: expected('f-crm-01'), status: 'in-progress' })
    expect(result.data.rollup.module.progress).toBe(expected('crm-lead'))

    const parent = await fnByCode('CRM-LD-01')
    const [mod] = await handle.db.select().from(modules).where(eq(modules.id, child.moduleId))
    expect(parent.progressPercent).toBe(expected('f-crm-01'))
    expect(mod.progressPercent).toBe(expected('crm-lead'))
  })

  it('marks a parent done once every sub-function is done', async () => {
    for (const code of ['CRM-LD-01.2', 'CRM-LD-01.3']) {
      const fn = await fnByCode(code)
      await updateFunction(handle.db, crm, fn.id, { status: 'done', progress: 100 })
    }
    expect(await fnByCode('CRM-LD-01')).toMatchObject({ status: 'done', progressPercent: 100 })
  })

  it('edits the details of a parent but not its rolled-up figures', async () => {
    const parent = await fnByCode('CRM-LD-01')
    const refused = await updateFunction(handle.db, crm, parent.id, { progress: 100 })
    expect(refused).toEqual({ kind: 'invalid', errors: { progress: 'Rolled up from its sub-functions. Edit those instead.' } })
    const saved = await updateFunction(handle.db, crm, parent.id, { name: 'Lead capture (all channels)' })
    expect(saved.kind === 'ok' && saved.data.function).toMatchObject({ name: 'Lead capture (all channels)', mandays: 15 })
  })

  it('refuses a code another function uses and a PIC that does not exist', async () => {
    const fn = await fnByCode('CRM-LD-02')
    expect(await updateFunction(handle.db, crm, fn.id, { code: 'crm-ld-03', pic: '00000000-0000-4000-8000-000000000000' })).toEqual({
      kind: 'invalid',
      errors: { code: 'CRM-LD-03 is already used in this project.', pic: 'Choose a PIC from the team.' },
    })
  })

  it('changes the PIC and the document, dropping the link of the old file', async () => {
    const fn = await fnByCode('CRM-LD-02')
    await handle.db.update(functions).set({ docUrl: 'https://files.example.com/fsd-lead-scoring.docx' }).where(eq(functions.id, fn.id))
    const [bayu] = await handle.db.select({ id: users.id }).from(users).where(eq(users.name, 'Bayu Prakoso'))

    const kept = await updateFunction(handle.db, crm, fn.id, { pic: bayu.id })
    expect(kept.kind === 'ok' && kept.data.function).toMatchObject({ pic: { id: bayu.id, name: 'Bayu Prakoso' }, doc: { url: 'https://files.example.com/fsd-lead-scoring.docx' } })
    const replaced = await updateFunction(handle.db, crm, fn.id, { doc: { kind: 'FSD', name: 'FSD Lead Scoring.docx', version: '1.1' } })
    expect(replaced.kind === 'ok' && replaced.data.function.doc).toEqual({ kind: 'FSD', name: 'FSD Lead Scoring.docx', version: '1.1', url: null })
    const removed = await updateFunction(handle.db, crm, fn.id, { doc: null })
    expect(removed.kind === 'ok' && removed.data.function.doc).toBeNull()
  })

  it('finds nothing for a function of another project', async () => {
    const [core] = await handle.db.select({ id: projects.id }).from(projects).where(eq(projects.code, 'CBM-01'))
    const fn = await fnByCode('CRM-LD-02')
    expect(await updateFunction(handle.db, core.id, fn.id, { name: 'Moved' })).toEqual({ kind: 'not_found' })
  })
})
