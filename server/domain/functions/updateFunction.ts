import { and, eq, ne } from 'drizzle-orm'
import { z } from 'zod'
import type { Db } from '../../db/client'
import { functions, modules, users } from '../../db/schema'
import { weightedProgress } from './functionTree'
import { parentStatus, validateFunctionChanges, type FieldErrors, type FunctionPatchBody } from './functionRules'

type Tx = Parameters<Parameters<Db['transaction']>[0]>[0]
type Figures = { id: string; mandays: number; progress: number }

export type UpdatedFunction = {
  function: {
    id: string
    code: string
    name: string
    description: string | null
    type: string
    complexity: string
    mandays: number
    pic: { id: string; name: string }
    status: string
    progress: number
    doc: { kind: string; name: string; version: string; url: string | null } | null
  }
  // New stored figures of what rolls up from this function.
  rollup: { parentFunction: (Figures & { status: string }) | null; module: Figures }
}

export type UpdateResult =
  | { kind: 'not_found' }
  | { kind: 'invalid'; errors: FieldErrors }
  | { kind: 'ok'; data: UpdatedFunction }

const isUniqueViolation = (error: unknown, constraint: string) => {
  const e = error as { code?: string; constraint?: string; cause?: { code?: string; constraint?: string } }
  const pg = e.cause ?? e
  return pg.code === '23505' && pg.constraint === constraint
}

const sameDoc = (doc: { kind: string; name: string; version: string } | null, fn: typeof functions.$inferSelect) =>
  doc !== null && doc.kind === fn.docKind && doc.name === fn.docName && doc.version === fn.docVersion

/**
 * Recomputes and stores the rolled-up figures under a module: each function with sub-functions
 * (man-day weighted progress and derived status) and the module itself (PRD rule 1).
 */
async function rollUpModule(tx: Tx, moduleId: string) {
  const rows = await tx
    .select({ id: functions.id, parentId: functions.parentFunctionId, mandays: functions.estimateMandays, progress: functions.progressPercent, status: functions.status })
    .from(functions)
    .where(eq(functions.moduleId, moduleId))
  const parents = new Map<string, Figures & { status: string }>()
  const top: { mandays: number; progress: number }[] = []
  for (const row of rows.filter(r => !r.parentId)) {
    const children = rows.filter(r => r.parentId === row.id)
    if (!children.length) {
      top.push(row)
      continue
    }
    const figures = { id: row.id, mandays: children.reduce((s, c) => s + c.mandays, 0), progress: weightedProgress(children), status: parentStatus(children.map(c => c.status)) }
    parents.set(row.id, figures)
    top.push(figures)
    await tx.update(functions).set({ progressPercent: figures.progress, status: figures.status }).where(eq(functions.id, row.id))
  }
  const module = { id: moduleId, mandays: top.reduce((s, f) => s + f.mandays, 0), progress: weightedProgress(top) }
  await tx.update(modules).set({ progressPercent: module.progress }).where(eq(modules.id, moduleId))
  return { parents, module }
}

/**
 * Saves the edited details of one function of a project. The same rules as the edit form apply;
 * on success the function's parent and module are rolled up again in the same transaction.
 */
export async function updateFunction(db: Db, projectId: string, functionId: string, body: FunctionPatchBody): Promise<UpdateResult> {
  try {
    return await db.transaction(async tx => {
      const [fn] = await tx
        .select()
        .from(functions)
        .where(and(eq(functions.id, functionId), eq(functions.projectId, projectId)))
        .for('update')
      if (!fn) return { kind: 'not_found' }

      const [children, sameCode, pic] = await Promise.all([
        tx.select({ id: functions.id }).from(functions).where(eq(functions.parentFunctionId, fn.id)).limit(1),
        body.code === undefined
          ? Promise.resolve([])
          : tx
              .select({ code: functions.functionCode })
              .from(functions)
              .where(and(eq(functions.projectId, projectId), ne(functions.id, fn.id), eq(functions.functionCode, body.code.trim().toUpperCase()))),
        body.pic === undefined || body.pic === fn.picId
          ? Promise.resolve([{ id: fn.picId }])
          : z.uuid().safeParse(body.pic).success
            ? tx.select({ id: users.id }).from(users).where(and(eq(users.id, body.pic), eq(users.isActive, true)))
            : Promise.resolve([]),
      ])

      const current = {
        name: fn.name,
        code: fn.functionCode,
        pic: fn.picId,
        type: fn.type,
        complexity: fn.complexity,
        description: fn.description,
        mandays: fn.estimateMandays,
        status: fn.status,
        progress: fn.progressPercent,
        doc: fn.docKind ? { kind: fn.docKind, name: fn.docName!, version: fn.docVersion! } : null,
      }
      const { errors, changes } = validateFunctionChanges(current, body, {
        isParent: children.length > 0,
        codeTaken: () => sameCode.length > 0,
        picExists: pic.length > 0,
      })
      if (!changes) return { kind: 'invalid', errors }

      await tx
        .update(functions)
        .set({
          name: changes.name,
          functionCode: changes.code,
          picId: changes.pic,
          type: changes.type,
          complexity: changes.complexity,
          description: changes.description,
          ...(changes.mandays === undefined ? {} : { estimateMandays: changes.mandays, status: changes.status, progressPercent: changes.progress }),
          docKind: changes.doc?.kind ?? null,
          docName: changes.doc?.name ?? null,
          docVersion: changes.doc?.version ?? null,
          // The link belongs to the stored file: a different document drops it.
          docUrl: sameDoc(changes.doc, fn) ? fn.docUrl : null,
        })
        .where(eq(functions.id, fn.id))

      const { parents, module } = await rollUpModule(tx, fn.moduleId)
      const [saved] = await tx
        .select({ fn: functions, picName: users.name })
        .from(functions)
        .innerJoin(users, eq(users.id, functions.picId))
        .where(eq(functions.id, fn.id))
      const own = parents.get(fn.id)
      return {
        kind: 'ok',
        data: {
          function: {
            id: saved.fn.id,
            code: saved.fn.functionCode,
            name: saved.fn.name,
            description: saved.fn.description,
            type: saved.fn.type,
            complexity: saved.fn.complexity,
            mandays: own?.mandays ?? saved.fn.estimateMandays,
            pic: { id: saved.fn.picId, name: saved.picName },
            status: saved.fn.status,
            progress: saved.fn.progressPercent,
            doc: saved.fn.docKind ? { kind: saved.fn.docKind, name: saved.fn.docName!, version: saved.fn.docVersion!, url: saved.fn.docUrl } : null,
          },
          rollup: { parentFunction: fn.parentFunctionId ? parents.get(fn.parentFunctionId) ?? null : null, module },
        },
      }
    })
  } catch (error) {
    // Another request took the code between the check and the save.
    if (isUniqueViolation(error, 'functions_project_code_uq')) return { kind: 'invalid', errors: { code: `${body.code?.trim().toUpperCase()} is already used in this project.` } }
    throw error
  }
}

