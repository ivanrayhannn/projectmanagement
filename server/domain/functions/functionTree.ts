import { asc, eq } from 'drizzle-orm'
import type { Db } from '../../db/client'
import { functions, modules, projects, users } from '../../db/schema'

type FunctionRow = {
  id: string
  moduleId: string
  parentId: string | null
  code: string
  name: string
  description: string | null
  type: 'Screen' | 'Report' | 'Batch' | 'Interface'
  complexity: 'Low' | 'Medium' | 'High'
  mandays: number
  pic: { id: string; name: string }
  status: 'not-started' | 'in-progress' | 'in-review' | 'done'
  progress: number
  doc: { kind: 'FSD' | 'UISS' | 'TSD'; name: string; version: string; url: string | null } | null
}

type ModuleRow = { id: string; name: string; description: string | null; order: number }

export type FunctionNode = Omit<FunctionRow, 'moduleId' | 'parentId'> & { children: FunctionNode[] }
export type ModuleNode = ModuleRow & { mandays: number; progress: number; count: number; children: FunctionNode[] }
export type FunctionTree = {
  project: { id: string; code: string; name: string; mandays: number; progress: number; count: number }
  modules: ModuleNode[]
}

type Figures = { mandays: number; progress: number }

/** Progress weighted by man-days (PRD rule 1); equal weights when nothing has an estimate. */
export function weightedProgress(nodes: Figures[]): number {
  if (!nodes.length) return 0
  const mandays = nodes.reduce((sum, n) => sum + n.mandays, 0)
  if (mandays === 0) return Math.round(nodes.reduce((sum, n) => sum + n.progress, 0) / nodes.length)
  return Math.round(nodes.reduce((sum, n) => sum + n.progress * n.mandays, 0) / mandays)
}

const byCode = (a: { code: string }, b: { code: string }) => a.code.localeCompare(b.code, 'en', { numeric: true })

/**
 * Module > Function > Sub-function tree of one project, as the Function List shows it: modules by
 * order, functions by code (CRM-LD-2 before CRM-LD-10). A parent's man-days are the sum of its
 * children and its progress their man-day weighted average, computed here from the leaves so the
 * tree always adds up. Modules count their functions including sub-functions; the project's
 * progress is weighted over the modules that have functions.
 */
export function buildFunctionTree(project: { id: string; code: string; name: string }, moduleRows: ModuleRow[], functionRows: FunctionRow[]): FunctionTree {
  const byParent = new Map<string, FunctionRow[]>()
  for (const f of [...functionRows].sort(byCode)) {
    const key = f.parentId ?? 'module:' + f.moduleId
    byParent.set(key, [...(byParent.get(key) ?? []), f])
  }
  const node = ({ moduleId: _m, parentId: _p, ...fn }: FunctionRow): FunctionNode => {
    const children = (byParent.get(fn.id) ?? []).map(node)
    if (!children.length) return { ...fn, children }
    return { ...fn, mandays: children.reduce((sum, c) => sum + c.mandays, 0), progress: weightedProgress(children), children }
  }
  const tree = [...moduleRows]
    .sort((a, b) => a.order - b.order)
    .map(m => {
      const children = (byParent.get('module:' + m.id) ?? []).map(node)
      return {
        ...m,
        mandays: children.reduce((sum, c) => sum + c.mandays, 0),
        progress: weightedProgress(children),
        count: functionRows.filter(f => f.moduleId === m.id).length,
        children,
      }
    })
  return {
    project: {
      ...project,
      mandays: tree.reduce((sum, m) => sum + m.mandays, 0),
      progress: weightedProgress(tree.filter(m => m.children.length)),
      count: functionRows.length,
    },
    modules: tree,
  }
}

/** The Function List of a project, or null when the project does not exist. */
export async function loadFunctionTree(db: Db, projectId: string): Promise<{ data: FunctionTree } | null> {
  const [project] = await db.select({ id: projects.id, code: projects.code, name: projects.name }).from(projects).where(eq(projects.id, projectId))
  if (!project) return null
  const [moduleRows, rows] = await Promise.all([
    db
      .select({ id: modules.id, name: modules.name, description: modules.description, order: modules.orderIndex })
      .from(modules)
      .where(eq(modules.projectId, projectId))
      .orderBy(asc(modules.orderIndex), asc(modules.name)),
    db
      .select({ fn: functions, picName: users.name })
      .from(functions)
      .innerJoin(users, eq(users.id, functions.picId))
      .where(eq(functions.projectId, projectId)),
  ])
  const functionRows: FunctionRow[] = rows.map(({ fn, picName }) => ({
    id: fn.id,
    moduleId: fn.moduleId,
    parentId: fn.parentFunctionId,
    code: fn.functionCode,
    name: fn.name,
    description: fn.description,
    type: fn.type,
    complexity: fn.complexity,
    mandays: fn.estimateMandays,
    pic: { id: fn.picId, name: picName },
    status: fn.status,
    progress: fn.progressPercent,
    doc: fn.docKind ? { kind: fn.docKind, name: fn.docName!, version: fn.docVersion!, url: fn.docUrl } : null,
  }))
  return { data: buildFunctionTree(project, moduleRows, functionRows) }
}
