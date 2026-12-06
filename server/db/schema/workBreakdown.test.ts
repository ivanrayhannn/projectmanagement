import { eq, sql } from 'drizzle-orm'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { demoDatabase, testDatabaseUrl } from '../../test/database'
import { functions, modules, projects, tasks, users } from './index'

// The database itself keeps the work breakdown consistent, whatever code writes to it.
describe.skipIf(!testDatabaseUrl)('work breakdown schema (modules, functions, tasks)', () => {
  let handle: Awaited<ReturnType<typeof demoDatabase>>
  let db: typeof handle.db
  let projectA: string
  let projectB: string
  let pic: string

  // Postgres error code of a failed statement: 23503 foreign key, 23505 unique, 23514 check.
  async function failure(promise: Promise<unknown>) {
    try {
      await promise
    } catch (error) {
      const e = error as { code?: string; cause?: { code?: string; constraint?: string } }
      return { code: e.cause?.code ?? e.code, constraint: e.cause?.constraint }
    }
    throw new Error('Expected the statement to fail')
  }

  const addModule = (projectId: string, name: string) =>
    db.insert(modules).values({ projectId, name }).returning().then(r => r[0])

  const fnValues = (projectId: string, moduleId: string, functionCode: string, extra: Partial<typeof functions.$inferInsert> = {}) => ({
    projectId, moduleId, functionCode, name: `Function ${functionCode}`, type: 'Screen' as const, complexity: 'Low' as const,
    estimateMandays: 2, picId: pic, ...extra,
  })
  const addFunction = (...args: Parameters<typeof fnValues>) => db.insert(functions).values(fnValues(...args)).returning().then(r => r[0])

  beforeAll(async () => {
    handle = await demoDatabase()
    db = handle.db
    const list = await db.select({ id: projects.id }).from(projects).orderBy(projects.code).limit(2)
    ;[projectA, projectB] = list.map(p => p.id)
    pic = (await db.select({ id: users.id }).from(users).limit(1))[0].id
  })
  beforeEach(async () => {
    await db.execute(sql`truncate table tasks, functions, modules cascade`)
  })
  afterAll(async () => {
    await handle?.pool.end()
  })

  it('stores a module, a function with a sub-function and a task under it', async () => {
    const mod = await addModule(projectA, 'Lead Management')
    const parent = await addFunction(projectA, mod.id, 'CRM-LD-01', { estimateMandays: 0, status: 'in-progress' })
    const child = await addFunction(projectA, mod.id, 'CRM-LD-01.1', { parentFunctionId: parent.id, estimateMandays: 3.5, status: 'done', progressPercent: 100, docKind: 'FSD', docName: 'FSD Lead.docx', docVersion: '1.2' })
    const [task] = await db.insert(tasks).values({ code: 'TSK-1', projectId: projectA, functionId: child.id, title: 'Build the web lead form' }).returning()
    expect(child.parentFunctionId).toBe(parent.id)
    expect(task).toMatchObject({ status: 'open', priority: 'Medium', type: 'Task', actualHours: 0, closedAt: null })
  })

  it('never links a row into another project', async () => {
    const modA = await addModule(projectA, 'Module A')
    const modB = await addModule(projectB, 'Module B')
    expect(await failure(addFunction(projectA, modB.id, 'X-01'))).toMatchObject({ code: '23503', constraint: 'functions_module_fk' })

    const fnB = await addFunction(projectB, modB.id, 'X-01')
    expect(await failure(addFunction(projectA, modA.id, 'X-01.1', { parentFunctionId: fnB.id }))).toMatchObject({ code: '23503', constraint: 'functions_parent_fk' })
    expect(await failure(db.insert(tasks).values({ code: 'TSK-2', projectId: projectA, functionId: fnB.id, title: 'Wrong project' }))).toMatchObject({ code: '23503', constraint: 'tasks_function_fk' })

    const [taskB] = await db.insert(tasks).values({ code: 'TSK-3', projectId: projectB, title: 'Parent in B' }).returning()
    expect(await failure(db.insert(tasks).values({ code: 'TSK-4', projectId: projectA, parentTaskId: taskB.id, title: 'Child in A' }))).toMatchObject({ code: '23503', constraint: 'tasks_parent_fk' })
  })

  it('keeps module names and function codes unique per project', async () => {
    const modA = await addModule(projectA, 'Payroll Engine')
    expect(await failure(addModule(projectA, 'payroll engine'))).toMatchObject({ code: '23505', constraint: 'modules_project_name_uq' })
    await addModule(projectB, 'Payroll Engine')

    await addFunction(projectA, modA.id, 'HRM-PAY-01')
    expect(await failure(addFunction(projectA, modA.id, 'HRM-PAY-01'))).toMatchObject({ code: '23505', constraint: 'functions_project_code_uq' })
    expect(await failure(addFunction(projectA, modA.id, 'hrm-pay-02'))).toMatchObject({ code: '23514', constraint: 'functions_code_format' })
  })

  it('applies the Function List rules on status, progress, man-days and documents', async () => {
    const mod = await addModule(projectA, 'Rules')
    const cases: [Partial<typeof functions.$inferInsert>, string][] = [
      [{ status: 'done', progressPercent: 90 }, 'functions_status_progress'],
      [{ status: 'not-started', progressPercent: 10 }, 'functions_status_progress'],
      [{ estimateMandays: 1.25 }, 'functions_mandays'],
      [{ estimateMandays: 251 }, 'functions_mandays'],
      [{ docKind: 'FSD' }, 'functions_doc_complete'],
      [{ docKind: 'TSD', docName: 'TSD.docx', docVersion: 'v1' }, 'functions_doc_version_format'],
    ]
    for (const [extra, constraint] of cases) {
      expect(await failure(addFunction(projectA, mod.id, 'R-01', extra))).toMatchObject({ code: '23514', constraint })
    }
  })

  it('sets closed_at exactly when a task is done', async () => {
    expect(await failure(db.insert(tasks).values({ code: 'TSK-5', projectId: projectA, title: 'Done', status: 'done' }))).toMatchObject({ code: '23514', constraint: 'tasks_closed_when_done' })
    expect(await failure(db.insert(tasks).values({ code: 'TSK-6', projectId: projectA, title: 'Open', closedAt: new Date() }))).toMatchObject({ code: '23514', constraint: 'tasks_closed_when_done' })
    expect(await failure(db.insert(tasks).values({ code: 'tsk-7', projectId: projectA, title: 'Bad code' }))).toMatchObject({ code: '23514', constraint: 'tasks_code_format' })
  })

  it('refuses to delete a module that still has functions, and removes everything with its project', async () => {
    const mod = await addModule(projectA, 'Keep')
    const fn = await addFunction(projectA, mod.id, 'K-01')
    await db.insert(tasks).values({ code: 'TSK-8', projectId: projectA, functionId: fn.id, title: 'Under K-01' })
    expect(await failure(db.delete(modules).where(eq(modules.id, mod.id)))).toMatchObject({ code: '23503', constraint: 'functions_module_fk' })

    await db.transaction(async tx => {
      await tx.delete(projects).where(eq(projects.id, projectA))
      const [left] = await tx.select({ n: sql<number>`(select count(*) from modules) + (select count(*) from functions) + (select count(*) from tasks)` }).from(sql`(select 1) one`)
      expect(Number(left.n)).toBe(0)
      tx.rollback()
    }).catch(error => {
      if (!String(error?.message).includes('Rollback')) throw error
    })
  })
})
