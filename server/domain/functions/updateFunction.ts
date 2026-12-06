import { and, eq, ne } from 'drizzle-orm'
import { z } from 'zod'
import type { Db } from '../../db/client'
import { functions, tasks, users } from '../../db/schema'
import { rollUpProject } from '../progress/rollup'
import { validateFunctionChanges, type FieldErrors, type FunctionPatchBody } from './functionRules'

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
  rollup: { parentFunction: (Figures & { status: string }) | null; module: Figures; project: { mandays: number; progress: number } | null }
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
 * Saves the edited details of one function of a project. The same rules as the edit form apply;
 * on success the project is rolled up again (PRD rule 1) in the same transaction.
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

      // One after another: a transaction runs on a single connection.
      const children = await tx.select({ id: functions.id }).from(functions).where(eq(functions.parentFunctionId, fn.id)).limit(1)
      const ownTasks = await tx.select({ id: tasks.id }).from(tasks).where(eq(tasks.functionId, fn.id)).limit(1)
      const sameCode =
        body.code === undefined
          ? []
          : await tx
              .select({ code: functions.functionCode })
              .from(functions)
              .where(and(eq(functions.projectId, projectId), ne(functions.id, fn.id), eq(functions.functionCode, body.code.trim().toUpperCase())))
      const pic =
        body.pic === undefined || body.pic === fn.picId
          ? [{ id: fn.picId }]
          : z.uuid().safeParse(body.pic).success
            ? await tx.select({ id: users.id }).from(users).where(and(eq(users.id, body.pic), eq(users.isActive, true)))
            : []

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
        hasTasks: ownTasks.length > 0,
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

      const rollup = await rollUpProject(tx, projectId)
      const [saved] = await tx
        .select({ fn: functions, picName: users.name })
        .from(functions)
        .innerJoin(users, eq(users.id, functions.picId))
        .where(eq(functions.id, fn.id))
      const figures = (id: string) => ({ id, ...rollup.functions.get(id)! })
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
            mandays: rollup.functions.get(fn.id)!.mandays,
            pic: { id: saved.fn.picId, name: saved.picName },
            status: saved.fn.status,
            progress: saved.fn.progressPercent,
            doc: saved.fn.docKind ? { kind: saved.fn.docKind, name: saved.fn.docName!, version: saved.fn.docVersion!, url: saved.fn.docUrl } : null,
          },
          rollup: {
            parentFunction: fn.parentFunctionId ? figures(fn.parentFunctionId) : null,
            module: { id: fn.moduleId, ...rollup.modules.get(fn.moduleId)! },
            project: rollup.project,
          },
        },
      }
    })
  } catch (error) {
    // Another request took the code between the check and the save.
    if (isUniqueViolation(error, 'functions_project_code_uq')) return { kind: 'invalid', errors: { code: `${body.code?.trim().toUpperCase()} is already used in this project.` } }
    throw error
  }
}

