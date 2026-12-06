import { eq } from 'drizzle-orm'
import { z } from 'zod'
import type { Db } from '../../db/client'
import { functions, projects } from '../../db/schema'
import { computeRollup, rollUpProject, type RollupInput } from '../progress/rollup'
import { loadFunctionContext, type FunctionContext } from './functionContext'
import { validateFunctionChanges, type FunctionPatchBody } from './functionRules'

// Bulk edit of the Function List, the server side of validateBulkEdit (src/lib/functionRules.js):
// one set of values checked against every selected function with the single-edit rules.

export const BULK_FIELDS = ['pic', 'type', 'complexity', 'status', 'progress'] as const
type BulkField = (typeof BULK_FIELDS)[number]
const MAX_TARGETS = 500

/** Body of PATCH /api/projects/{id}/functions: the functions and the values to set on each. */
export const bulkUpdateBody = z
  .object({
    ids: z
      .array(z.uuid({ message: 'Use function ids.' }))
      .min(1, { message: 'Select at least one function.' })
      .max(MAX_TARGETS, { message: `Edit at most ${MAX_TARGETS} functions at once.` })
      .refine(ids => new Set(ids).size === ids.length, { message: 'Each function once.' }),
    set: z
      .object({
        pic: z.string().min(1),
        type: z.string().min(1),
        complexity: z.string().min(1),
        status: z.string().min(1),
        progress: z.number(),
      })
      .partial()
      .strict()
      .refine(set => Object.keys(set).length > 0, { message: 'Choose at least one value to change.' }),
  })
  .strict()

export type BulkSet = z.infer<typeof bulkUpdateBody>['set']

type Target = FunctionContext['functions'][number]

export type BulkRow = {
  id: string
  code: string
  name: string
  patch: Partial<Record<BulkField, string | number>>
  changed: boolean
  errors: string[]
}

/**
 * Checks the values against each target: fields not set keep the function's value; a new status
 * with no progress takes the progress it implies (Done 100, Not started 0) unless the progress
 * follows tasks; status and progress are ignored on functions with sub-functions. Pure.
 */
export function planBulkUpdate(targets: Target[], set: BulkSet, { all, picExists }: { all: Target[]; picExists: boolean }): BulkRow[] {
  return targets.map(fn => {
    const isParent = all.some(f => f.parentId === fn.id)
    let progress = set.progress
    if (progress === undefined && !fn.hasTasks && set.status === 'done') progress = 100
    if (progress === undefined && !fn.hasTasks && set.status === 'not-started') progress = 0
    const body: FunctionPatchBody = {}
    if (set.pic) body.pic = set.pic
    if (set.type) body.type = set.type
    if (set.complexity) body.complexity = set.complexity
    if (!isParent) {
      if (set.status) body.status = set.status
      if (progress !== undefined) body.progress = progress
    }
    const checked = validateFunctionChanges(fn, body, { isParent, hasTasks: fn.hasTasks, codeTaken: () => false, picExists: set.pic ? picExists : true })
    const patch: BulkRow['patch'] = {}
    if (checked.changes) {
      for (const key of BULK_FIELDS) {
        const next = checked.changes[key]
        if (next !== undefined && next !== fn[key]) patch[key] = next
      }
    }
    const errors = Object.values(checked.errors)
    return { id: fn.id, code: fn.code, name: fn.name, patch, changed: !errors.length && Object.keys(patch).length > 0, errors }
  })
}

export type ProgressImpact = {
  project: { before: number | null; after: number | null }
  nodes: { id: string; kind: 'module' | 'function'; code: string | null; name: string; before: number; after: number }[]
}

/** What the patches do to the rolled-up figures: the project, and each parent or module that moves. */
export function progressImpact(ctx: FunctionContext, rows: BulkRow[]): ProgressImpact {
  const input = (patches: Map<string, BulkRow['patch']>): RollupInput => ({
    functions: ctx.functions.map(f => {
      const p = patches.get(f.id) ?? {}
      return {
        id: f.id,
        moduleId: f.moduleId,
        parentId: f.parentId,
        mandays: f.mandays,
        progress: (p.progress as number | undefined) ?? f.progress,
        status: ((p.status as string | undefined) ?? f.status) as RollupInput['functions'][number]['status'],
      }
    }),
    modules: ctx.modules,
    // Stored progress already follows the tasks, and a bulk edit does not touch them.
    tasksByFunction: new Map(),
  })
  const before = computeRollup(input(new Map()))
  const after = computeRollup(input(new Map(rows.filter(r => r.changed).map(r => [r.id, r.patch]))))
  const parents = new Set(ctx.functions.map(f => f.parentId).filter(Boolean))
  const nodes: ProgressImpact['nodes'] = []
  for (const m of ctx.modules) {
    const was = before.modules.get(m.id)!.progress
    const now = after.modules.get(m.id)!.progress
    if (was !== now) nodes.push({ id: m.id, kind: 'module', code: null, name: m.name, before: was, after: now })
  }
  for (const f of ctx.functions.filter(f => parents.has(f.id))) {
    const was = before.functions.get(f.id)!.progress
    const now = after.functions.get(f.id)!.progress
    if (was !== now) nodes.push({ id: f.id, kind: 'function', code: f.code, name: f.name, before: was, after: now })
  }
  return { project: { before: before.project?.progress ?? null, after: after.project?.progress ?? null }, nodes }
}

export type BulkResult =
  | { kind: 'not_found'; missing: string[] | null }
  | { kind: 'invalid'; rows: BulkRow[] }
  | { kind: 'ok'; rows: BulkRow[]; counts: { changed: number; skipped: number; errors: number }; impact: ProgressImpact; applied: boolean }

const counts = (rows: BulkRow[]) => ({
  changed: rows.filter(r => r.changed).length,
  skipped: rows.filter(r => !r.changed && !r.errors.length).length,
  errors: rows.filter(r => r.errors.length).length,
})

/**
 * Plans the bulk edit, and unless dryRun saves it: all of it or nothing. Any function that cannot
 * take the values makes the whole edit invalid, as on screen. Saving rolls the project up.
 */
export async function bulkUpdateFunctions(db: Db, projectId: string, ids: string[], set: BulkSet, { dryRun = false } = {}): Promise<BulkResult> {
  return db.transaction(async tx => {
    const [project] = await tx.select({ id: projects.id }).from(projects).where(eq(projects.id, projectId)).for(dryRun ? 'share' : 'update')
    if (!project) return { kind: 'not_found', missing: null }
    const ctx = await loadFunctionContext(tx, projectId)
    const byId = new Map(ctx.functions.map(f => [f.id, f]))
    const missing = ids.filter(id => !byId.has(id))
    if (missing.length) return { kind: 'not_found', missing }

    const picExists = set.pic ? ctx.people.some(p => p.id === set.pic) : true
    const rows = planBulkUpdate(ids.map(id => byId.get(id)!), set, { all: ctx.functions, picExists })
    if (rows.some(r => r.errors.length)) return { kind: 'invalid', rows }

    const impact = progressImpact(ctx, rows)
    const changed = rows.filter(r => r.changed)
    if (!dryRun && changed.length) {
      for (const r of changed) {
        const p = r.patch
        await tx
          .update(functions)
          .set({
            ...(p.pic === undefined ? {} : { picId: p.pic as string }),
            ...(p.type === undefined ? {} : { type: p.type as typeof functions.$inferInsert.type }),
            ...(p.complexity === undefined ? {} : { complexity: p.complexity as typeof functions.$inferInsert.complexity }),
            ...(p.status === undefined ? {} : { status: p.status as typeof functions.$inferInsert.status }),
            ...(p.progress === undefined ? {} : { progressPercent: p.progress as number }),
          })
          .where(eq(functions.id, r.id))
      }
      await rollUpProject(tx, projectId)
    }
    return { kind: 'ok', rows, counts: counts(rows), impact, applied: !dryRun && changed.length > 0 }
  })
}
