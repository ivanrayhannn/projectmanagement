import { eq } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { FUNCTIONS, MODULES } from '../../../src/data/functions.js'
import { PROJECTS } from '../../../src/data/portfolio.js'
import { TEAM } from '../../../src/data/team.js'
import { buildFunctionTree as dashboardTree } from '../../../src/lib/functionTree.js'
import { projects } from '../../db/schema'
import { demoDatabase, testDatabaseUrl } from '../../test/database'
import { buildFunctionTree, loadFunctionTree, weightedProgress } from './functionTree'

type Node = { code?: string; name: string; mandays: number; progress: number; count?: number; children: Node[] }

// What the screen shows of a tree, without ids: names, codes, figures and order.
const shape = (node: Node): unknown => ({
  label: node.code ?? node.name,
  mandays: node.mandays,
  progress: node.progress,
  ...(node.count === undefined ? {} : { count: node.count }),
  children: node.children.map(shape),
})

const project = { id: 'p', code: 'P-01', name: 'Project' }
const leaf = (id: string, code: string, mandays: number, progress: number, parentId: string | null = null, moduleId = 'm1') => ({
  id, moduleId, parentId, code, name: code, description: null, type: 'Screen' as const, complexity: 'Low' as const, mandays,
  pic: { id: 'u', name: 'U' }, status: 'in-progress' as const, progress, doc: null,
})

describe('buildFunctionTree', () => {
  it('rolls man-days and weighted progress up from the leaves', () => {
    const tree = buildFunctionTree(project, [{ id: 'm1', name: 'M', description: null, order: 1 }], [
      leaf('a', 'X-01', 0, 0),
      leaf('a1', 'X-01.1', 2, 100, 'a'),
      leaf('a2', 'X-01.2', 6, 50, 'a'),
      leaf('b', 'X-02', 2, 0),
    ])
    expect(tree.modules[0].children[0]).toMatchObject({ mandays: 8, progress: 63 })
    expect(tree.modules[0]).toMatchObject({ mandays: 10, progress: 50, count: 4 })
    expect(tree.project).toMatchObject({ mandays: 10, progress: 50, count: 4 })
  })

  it('orders codes by their numbers and modules by order', () => {
    const tree = buildFunctionTree(project, [
      { id: 'm2', name: 'Second', description: null, order: 2 },
      { id: 'm1', name: 'First', description: null, order: 1 },
    ], [leaf('c', 'X-10', 1, 0), leaf('d', 'X-2', 1, 0), leaf('e', 'X-9', 1, 0, null, 'm2')])
    expect(tree.modules.map(m => m.name)).toEqual(['First', 'Second'])
    expect(tree.modules[0].children.map(f => f.code)).toEqual(['X-2', 'X-10'])
  })

  it('gives an empty module 0 and leaves it out of the project progress', () => {
    const tree = buildFunctionTree(project, [
      { id: 'm1', name: 'Done', description: null, order: 1 },
      { id: 'm2', name: 'Empty', description: null, order: 2 },
    ], [leaf('a', 'X-01', 2, 100)])
    expect(tree.modules[1]).toMatchObject({ mandays: 0, progress: 0, count: 0, children: [] })
    expect(tree.project.progress).toBe(100)
  })

  it('weights equally when nothing has an estimate', () => {
    expect(weightedProgress([{ mandays: 0, progress: 20 }, { mandays: 0, progress: 60 }])).toBe(40)
    expect(weightedProgress([])).toBe(0)
  })
})

describe.skipIf(!testDatabaseUrl)('loadFunctionTree (demo portfolio)', () => {
  let handle: Awaited<ReturnType<typeof demoDatabase>>
  const idOf = async (code: string) => (await handle.db.select({ id: projects.id }).from(projects).where(eq(projects.code, code)))[0].id

  beforeAll(async () => {
    handle = await demoDatabase()
  })
  afterAll(async () => {
    await handle?.pool.end()
  })

  it('shows every project exactly as the Function List screen builds it', async () => {
    for (const p of PROJECTS) {
      const result = await loadFunctionTree(handle.db, await idOf(p.code))
      const screen = dashboardTree(MODULES, FUNCTIONS, p.id)
      expect(result!.data.modules.map(m => shape(m as unknown as Node)), p.code).toEqual(screen.modules.map((m: Node) => shape(m)))
      expect(result!.data.project).toMatchObject({ code: p.code, name: p.name, mandays: screen.mandays, progress: screen.progress, count: screen.count })
    }
  })

  it('carries the PIC, status, type and document of each function', async () => {
    const result = await loadFunctionTree(handle.db, await idOf('CRM-P2'))
    const lead = result!.data.modules[0].children[0]
    const source = FUNCTIONS.find(f => f.code === lead.code)!
    expect(lead).toMatchObject({
      name: source.name,
      type: source.type,
      complexity: source.complexity,
      status: source.status,
      pic: { name: TEAM.find(m => m.id === source.pic)!.name },
      doc: { kind: 'FSD', name: 'FSD CRM Lead Capture.docx', version: '1.2', url: null },
    })
    expect(lead.children.map(c => c.code)).toEqual(['CRM-LD-01.1', 'CRM-LD-01.2', 'CRM-LD-01.3'])
  })

  it('answers null for a project that does not exist', async () => {
    expect(await loadFunctionTree(handle.db, '00000000-0000-4000-8000-000000000000')).toBeNull()
  })
})
