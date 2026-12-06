import { and, eq, sql } from 'drizzle-orm'
import type { Db } from '../../db/client'
import { functions, modules, tasks, users } from '../../db/schema'
import type { FunctionValues } from './functionRules'

type Tx = Parameters<Parameters<Db['transaction']>[0]>[0]

export type FunctionContext = {
  functions: (FunctionValues & { id: string; parentId: string | null; moduleId: string; hasTasks: boolean })[]
  modules: { id: string; name: string }[]
  // Active people who can be a PIC.
  people: { id: string; name: string; email: string }[]
}

/** The project's functions, modules and possible PICs, as the import and bulk edit rules read them. */
export async function loadFunctionContext(tx: Tx | Db, projectId: string): Promise<FunctionContext> {
  const rows = await tx.select().from(functions).where(eq(functions.projectId, projectId))
  const withTasks = await tx
    .selectDistinct({ id: tasks.functionId })
    .from(tasks)
    .where(and(eq(tasks.projectId, projectId), sql`${tasks.functionId} is not null`))
  const taskSet = new Set(withTasks.map(t => t.id))
  const mods = await tx.select({ id: modules.id, name: modules.name }).from(modules).where(eq(modules.projectId, projectId))
  const people = await tx.select({ id: users.id, name: users.name, email: users.email }).from(users).where(eq(users.isActive, true))
  return {
    functions: rows.map(f => ({
      id: f.id,
      parentId: f.parentFunctionId,
      moduleId: f.moduleId,
      hasTasks: taskSet.has(f.id),
      name: f.name,
      code: f.functionCode,
      pic: f.picId,
      type: f.type,
      complexity: f.complexity,
      description: f.description,
      mandays: f.estimateMandays,
      status: f.status,
      progress: f.progressPercent,
      doc: f.docKind ? { kind: f.docKind, name: f.docName!, version: f.docVersion! } : null,
    })),
    modules: mods,
    people,
  }
}
