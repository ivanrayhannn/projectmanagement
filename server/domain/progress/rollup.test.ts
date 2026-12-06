import { and, eq } from 'drizzle-orm'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { FUNCTIONS, MODULES } from '../../../src/data/functions.js'
import { buildFunctionTree } from '../../../src/lib/functionTree.js'
import { seedDemoPortfolio } from '../../db/demoPortfolio'
import { functions, modules, projects, tasks } from '../../db/schema'
import { demoDatabase, testDatabaseUrl } from '../../test/database'
import { updateFunction } from '../functions/updateFunction'
import { computeRollup, progressFromTasks, rollUpProject, statusForProgress, weightedProgress, type RollupInput } from './rollup'

type ScreenNode = { id: string; progress: number; mandays: number; children: ScreenNode[] }

describe('weightedProgress and progressFromTasks', () => {
  it('weights by man-days, or equally when nothing has an estimate', () => {
    expect(weightedProgress([{ mandays: 1, progress: 100 }, { mandays: 3, progress: 0 }])).toBe(25)
    expect(weightedProgress([{ mandays: 0, progress: 100 }, { mandays: 0, progress: 0 }])).toBe(50)
    expect(weightedProgress([])).toBe(0)
  })

  it('counts a done task as 100% and a task without estimate as no weight', () => {
    expect(progressFromTasks([
      { estimateHours: 8, progress: 40, done: true },
      { estimateHours: 24, progress: 50, done: false },
      { estimateHours: null, progress: 90, done: false },
    ])).toBe(63)
  })
})

describe('statusForProgress', () => {
  it('keeps the status in line with progress that follows tasks', () => {
    expect(statusForProgress('not-started', 0)).toBe('not-started')
    expect(statusForProgress('not-started', 30)).toBe('in-progress')
    expect(statusForProgress('in-review', 80)).toBe('in-review')
    expect(statusForProgress('in-progress', 100)).toBe('in-review')
    expect(statusForProgress('done', 100)).toBe('done')
    expect(statusForProgress('done', 60)).toBe('in-progress')
    expect(statusForProgress('done', 0)).toBe('in-progress')
  })
})

describe('computeRollup', () => {
  // The prototype's Function Lists, as rows: parents carry no figures of their own.
  const input = (projectKey: string): RollupInput => ({
    functions: FUNCTIONS.filter(f => f.projectId === projectKey).map(f => ({
      id: f.id, moduleId: f.moduleId, parentId: f.parentId, mandays: f.mandays, progress: f.progress,
      status: f.status as 'not-started' | 'in-progress' | 'in-review' | 'done',
    })),
    modules: MODULES.filter(m => m.projectId === projectKey),
    tasksByFunction: new Map(),
  })

  it('gives every node the figures the Function List screen shows', () => {
    for (const key of ['crm', 'core', 'hrms']) {
      const rollup = computeRollup(input(key))
      const screen = buildFunctionTree(MODULES, FUNCTIONS, key)
      const walk = (node: ScreenNode) => {
        expect(rollup.functions.get(node.id), node.id).toMatchObject({ mandays: node.mandays, progress: node.progress })
        node.children.forEach(walk)
      }
      for (const m of screen.modules as ScreenNode[]) {
        expect(rollup.modules.get(m.id), m.id).toEqual({ mandays: m.mandays, progress: m.progress })
        m.children.forEach(walk)
      }
      expect(rollup.project).toEqual({ mandays: screen.mandays, progress: screen.progress })
    }
  })

  it('takes a function with tasks from its tasks, and rolls that up', () => {
    const base = input('crm')
    // CRM-LD-01.3 (4 man-days, not started) gets two tasks, one done.
    base.tasksByFunction.set('f-crm-01c', [
      { estimateHours: 8, progress: 100, done: true },
      { estimateHours: 8, progress: 0, done: false },
    ])
    const rollup = computeRollup(base)
    expect(rollup.functions.get('f-crm-01c')).toEqual({ mandays: 4, progress: 50, status: 'in-progress' })
    // (3 x 100 + 8 x 45 + 4 x 50) / 15
    expect(rollup.functions.get('f-crm-01')).toMatchObject({ mandays: 15, progress: 57, status: 'in-progress' })
  })

  it('leaves the project figure alone when no module has functions', () => {
    expect(computeRollup({ functions: [], modules: [{ id: 'm' }], tasksByFunction: new Map() }).project).toBeNull()
  })
})

describe.skipIf(!testDatabaseUrl)('rollUpProject (demo portfolio)', () => {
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

  it('stores the seeded Function List rolled up, parents and project included', async () => {
    const screen = buildFunctionTree(MODULES, FUNCTIONS, 'crm')
    expect((await fnByCode('CRM-LD-01')).progressPercent).toBe(screen.modules[0].children[0].progress)
    const [project] = await handle.db.select().from(projects).where(eq(projects.id, crm))
    expect(project.progressPercent).toBe(screen.progress)
  })

  it('moves a function, its parent, module and project when its tasks move, counting sub-tasks once', async () => {
    const fn = await fnByCode('CRM-LD-01.3')
    const [parentTask] = await handle.db
      .insert(tasks)
      .values({ code: 'TSK-900', projectId: crm, functionId: fn.id, title: 'Bulk upload', estimateHours: 40, progressPercent: 0 })
      .returning()
    await handle.db.insert(tasks).values([
      { code: 'TSK-901', projectId: crm, functionId: fn.id, parentTaskId: parentTask.id, title: 'Parser', estimateHours: 8, status: 'done', progressPercent: 100, closedAt: new Date() },
      { code: 'TSK-902', projectId: crm, functionId: fn.id, parentTaskId: parentTask.id, title: 'Upload screen', estimateHours: 8, status: 'progress', progressPercent: 50 },
    ])

    const rollup = await handle.db.transaction(tx => rollUpProject(tx, crm))
    expect(await fnByCode('CRM-LD-01.3')).toMatchObject({ progressPercent: 75, status: 'in-progress' })
    expect(await fnByCode('CRM-LD-01')).toMatchObject({ progressPercent: rollup.functions.get((await fnByCode('CRM-LD-01')).id)!.progress })
    const [mod] = await handle.db.select().from(modules).where(eq(modules.id, fn.moduleId))
    expect(mod.progressPercent).toBe(rollup.modules.get(fn.moduleId)!.progress)
    const [project] = await handle.db.select().from(projects).where(eq(projects.id, crm))
    expect(project.progressPercent).toBe(rollup.project!.progress)
  })

  it('refuses a manual progress on a function whose progress follows its tasks', async () => {
    const fn = await fnByCode('CRM-LD-02')
    await handle.db.insert(tasks).values({ code: 'TSK-903', projectId: crm, functionId: fn.id, title: 'Scoring rules', estimateHours: 16, progressPercent: 50 })
    expect(await updateFunction(handle.db, crm, fn.id, { progress: 90 })).toEqual({ kind: 'invalid', errors: { progress: 'Follows its tasks. Update their progress instead.' } })
    const saved = await updateFunction(handle.db, crm, fn.id, { mandays: 8 })
    expect(saved.kind === 'ok' && saved.data.function).toMatchObject({ mandays: 8, progress: 50, status: 'in-review' })
  })
})
