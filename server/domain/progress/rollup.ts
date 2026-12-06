import { and, eq, isNotNull, sql } from 'drizzle-orm'
import type { Db } from '../../db/client'
import { functions, modules, projects, tasks } from '../../db/schema'

// PRD business rule 1: a parent's progress is the man-day weighted average of its children.
//   function <- its tasks, parent function <- sub-functions, module <- functions, project <- modules.
// Every level rounds to a whole percent, as the Function List screen does (src/lib/functionTree.js).

type FunctionStatus = 'not-started' | 'in-progress' | 'in-review' | 'done'
type Weighted = { mandays: number; progress: number }

/** Progress weighted by man-days; equal weights when nothing has an estimate; 0 for no children. */
export function weightedProgress(nodes: Weighted[]): number {
  if (!nodes.length) return 0
  const mandays = nodes.reduce((sum, n) => sum + n.mandays, 0)
  if (mandays === 0) return Math.round(nodes.reduce((sum, n) => sum + n.progress, 0) / nodes.length)
  return Math.round(nodes.reduce((sum, n) => sum + n.progress * n.mandays, 0) / mandays)
}

/**
 * Progress of a function from its tasks: each task without sub-tasks counts once, weighted by its
 * estimate (hours, the same unit for every task, so the weights match man-days); a done task is 100%.
 */
export function progressFromTasks(list: { estimateHours: number | null; progress: number; done: boolean }[]): number {
  return weightedProgress(list.map(t => ({ mandays: t.estimateHours ?? 0, progress: t.done ? 100 : t.progress })))
}

/**
 * Status of a function with sub-functions: Done when all are done, Not started when none has
 * started, In review when all are in review or done, otherwise In progress.
 */
export function parentStatus(children: FunctionStatus[]): FunctionStatus {
  if (children.every(s => s === 'done')) return 'done'
  if (children.every(s => s === 'not-started')) return 'not-started'
  if (children.every(s => s === 'done' || s === 'in-review')) return 'in-review'
  return 'in-progress'
}

/**
 * Status of a function whose progress now follows its tasks, kept in line with that progress:
 * work under way moves Not started to In progress, all tasks done asks for review (Done stays Done),
 * and a Done function whose tasks reopen goes back to In progress.
 */
export function statusForProgress(status: FunctionStatus, progress: number): FunctionStatus {
  if (progress === 100) return status === 'done' || status === 'in-review' ? status : 'in-review'
  if (progress === 0) return status === 'done' ? 'in-progress' : status
  return status === 'not-started' || status === 'done' ? 'in-progress' : status
}

export type RollupInput = {
  functions: { id: string; moduleId: string; parentId: string | null; mandays: number; progress: number; status: FunctionStatus }[]
  modules: { id: string }[]
  // Leaf tasks per function id; a function with none keeps the progress entered for it.
  tasksByFunction: Map<string, { estimateHours: number | null; progress: number; done: boolean }[]>
}

export type Rollup = {
  functions: Map<string, { mandays: number; progress: number; status: FunctionStatus }>
  modules: Map<string, { mandays: number; progress: number }>
  // Null when no module has functions: nothing to roll up, the project keeps its figure.
  project: { mandays: number; progress: number } | null
}

/** Every rolled-up figure of one project, bottom-up. Pure: reads the input, writes nothing. */
export function computeRollup({ functions: fns, modules: mods, tasksByFunction }: RollupInput): Rollup {
  const out: Rollup = { functions: new Map(), modules: new Map(), project: null }
  const childrenOf = new Map<string, RollupInput['functions']>()
  for (const f of fns) if (f.parentId) childrenOf.set(f.parentId, [...(childrenOf.get(f.parentId) ?? []), f])

  const leaf = (f: RollupInput['functions'][number]) => {
    const list = tasksByFunction.get(f.id)
    if (!list?.length) return { mandays: f.mandays, progress: f.progress, status: f.status }
    const progress = progressFromTasks(list)
    return { mandays: f.mandays, progress, status: statusForProgress(f.status, progress) }
  }
  for (const f of fns.filter(f => !f.parentId)) {
    const children = childrenOf.get(f.id) ?? []
    if (!children.length) {
      out.functions.set(f.id, leaf(f))
      continue
    }
    const figures = children.map(c => {
      const own = leaf(c)
      out.functions.set(c.id, own)
      return own
    })
    out.functions.set(f.id, {
      mandays: figures.reduce((sum, c) => sum + c.mandays, 0),
      progress: weightedProgress(figures),
      status: parentStatus(figures.map(c => c.status)),
    })
  }

  for (const m of mods) {
    const top = fns.filter(f => f.moduleId === m.id && !f.parentId).map(f => out.functions.get(f.id)!)
    out.modules.set(m.id, { mandays: top.reduce((sum, f) => sum + f.mandays, 0), progress: weightedProgress(top) })
  }
  const filled = mods.filter(m => fns.some(f => f.moduleId === m.id)).map(m => out.modules.get(m.id)!)
  if (filled.length) out.project = { mandays: filled.reduce((sum, m) => sum + m.mandays, 0), progress: weightedProgress(filled) }
  return out
}

type Tx = Parameters<Parameters<Db['transaction']>[0]>[0]

/**
 * Recomputes and stores the rolled-up progress of a whole project: functions from their tasks,
 * parent functions (with their status), modules and the project. Writes only the rows whose figures
 * changed. Call it inside the transaction that changed a task, function or module.
 */
export async function rollUpProject(tx: Tx | Db, projectId: string): Promise<Rollup> {
  // One after another: a transaction runs on a single connection.
  const fns = await tx
    .select({ id: functions.id, moduleId: functions.moduleId, parentId: functions.parentFunctionId, mandays: functions.estimateMandays, progress: functions.progressPercent, status: functions.status })
    .from(functions)
    .where(eq(functions.projectId, projectId))
  const mods = await tx.select({ id: modules.id, progress: modules.progressPercent }).from(modules).where(eq(modules.projectId, projectId))
  const leafTasks = await tx
    .select({ functionId: tasks.functionId, estimateHours: tasks.estimateHours, progress: tasks.progressPercent, status: tasks.status })
    .from(tasks)
    .where(
      and(
        eq(tasks.projectId, projectId),
        isNotNull(tasks.functionId),
        sql`not exists (select 1 from ${tasks} as sub where sub.parent_task_id = ${tasks.id})`,
      ),
    )
  const tasksByFunction = new Map<string, { estimateHours: number | null; progress: number; done: boolean }[]>()
  for (const t of leafTasks) {
    const list = tasksByFunction.get(t.functionId!) ?? []
    list.push({ estimateHours: t.estimateHours, progress: t.progress, done: t.status === 'done' })
    tasksByFunction.set(t.functionId!, list)
  }
  const rollup = computeRollup({ functions: fns, modules: mods, tasksByFunction })

  for (const f of fns) {
    const next = rollup.functions.get(f.id)!
    if (next.progress !== f.progress || next.status !== f.status) {
      await tx.update(functions).set({ progressPercent: next.progress, status: next.status }).where(eq(functions.id, f.id))
    }
  }
  for (const m of mods) {
    const next = rollup.modules.get(m.id)!
    if (next.progress !== m.progress) await tx.update(modules).set({ progressPercent: next.progress }).where(eq(modules.id, m.id))
  }
  if (rollup.project) {
    await tx
      .update(projects)
      .set({ progressPercent: rollup.project.progress })
      .where(and(eq(projects.id, projectId), sql`${projects.progressPercent} <> ${rollup.project.progress}`))
  }
  return rollup
}
