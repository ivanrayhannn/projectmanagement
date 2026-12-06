import { eq, sql } from 'drizzle-orm'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { demoDatabase, testDatabaseUrl } from '../../test/database'
import { kanbanColumns, projects, users } from './index'

// The database keeps a project's board consistent: one column per status, names unique on the
// board, WIP limits from 1 to 99 or none.
describe.skipIf(!testDatabaseUrl)('kanban board schema (kanban_columns)', () => {
  let handle: Awaited<ReturnType<typeof demoDatabase>>
  let db: typeof handle.db
  let projectA: string
  let projectB: string

  // Postgres error code and constraint of a failed statement: 23505 unique, 23514 check.
  async function failure(promise: Promise<unknown>) {
    try {
      await promise
    } catch (error) {
      const e = error as { code?: string; cause?: { code?: string; constraint?: string } }
      return { code: e.cause?.code ?? e.code, constraint: e.cause?.constraint }
    }
    throw new Error('Expected the statement to fail')
  }

  const column = (projectId: string, extra: Partial<typeof kanbanColumns.$inferInsert> = {}) =>
    db.insert(kanbanColumns).values({ projectId, status: 'progress', label: 'On Progress', orderIndex: 1, ...extra }).returning().then(r => r[0])

  beforeAll(async () => {
    handle = await demoDatabase()
    db = handle.db
    ;[projectA, projectB] = (await db.select({ id: projects.id }).from(projects).orderBy(projects.code).limit(2)).map(p => p.id)
  })
  beforeEach(async () => {
    await db.execute(sql`truncate table kanban_columns`)
  })
  afterAll(async () => {
    await handle?.pool.end()
  })

  it('stores a board: renamed, reordered, hidden columns with WIP limits or none', async () => {
    await db.insert(kanbanColumns).values([
      { projectId: projectA, status: 'open', label: 'To Do', orderIndex: 0 },
      { projectId: projectA, status: 'progress', label: 'In Progress', orderIndex: 1, wipLimit: 6 },
      { projectId: projectA, status: 'pending', label: 'Blocked', orderIndex: 2, wipLimit: 3, isHidden: true },
      { projectId: projectA, status: 'done', label: 'Done', orderIndex: 3, wipLimit: null },
    ])
    const board = await db.select().from(kanbanColumns).where(eq(kanbanColumns.projectId, projectA)).orderBy(kanbanColumns.orderIndex)
    expect(board.map(c => [c.status, c.label, c.wipLimit, c.isHidden])).toEqual([
      ['open', 'To Do', null, false],
      ['progress', 'In Progress', 6, false],
      ['pending', 'Blocked', 3, true],
      ['done', 'Done', null, false],
    ])
  })

  it('keeps one column per status and unique names on a board, each project on its own', async () => {
    await column(projectA)
    expect(await failure(column(projectA, { label: 'Doing', orderIndex: 2 }))).toEqual({ code: '23505', constraint: 'kanban_columns_status_uq' })
    expect(await failure(column(projectA, { status: 'pending', label: 'ON PROGRESS', orderIndex: 2 }))).toEqual({ code: '23505', constraint: 'kanban_columns_label_uq' })
    expect(await column(projectB)).toMatchObject({ projectId: projectB, label: 'On Progress' })
  })

  it('refuses a blank or padded name, a negative order and a WIP limit outside 1 to 99', async () => {
    expect(await failure(column(projectA, { label: '   ' }))).toEqual({ code: '23514', constraint: 'kanban_columns_label_present' })
    expect(await failure(column(projectA, { label: ' Doing' }))).toEqual({ code: '23514', constraint: 'kanban_columns_label_present' })
    expect(await failure(column(projectA, { label: 'x'.repeat(25) }))).toMatchObject({ code: '22001' })
    expect(await failure(column(projectA, { orderIndex: -1 }))).toEqual({ code: '23514', constraint: 'kanban_columns_order_index' })
    for (const wipLimit of [0, 100]) expect(await failure(column(projectA, { wipLimit }))).toEqual({ code: '23514', constraint: 'kanban_columns_wip_limit' })
    expect(await column(projectA, { wipLimit: 99 })).toMatchObject({ wipLimit: 99 })
  })

  it('removes the board with its project', async () => {
    const [pic] = await db.select({ id: users.id }).from(users).limit(1)
    const [temp] = await db.insert(projects).values({ code: 'TMP-01', name: 'Temporary', methodology: 'Hybrid', picId: pic.id, startDate: '2026-12-01', targetGoLive: '2027-03-01' }).returning({ id: projects.id })
    await column(temp.id)
    await db.delete(projects).where(eq(projects.id, temp.id))
    expect(await db.select().from(kanbanColumns).where(eq(kanbanColumns.projectId, temp.id))).toEqual([])
  })
})
