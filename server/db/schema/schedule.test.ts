import { eq, sql } from 'drizzle-orm'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { demoDatabase, testDatabaseUrl } from '../../test/database'
import { functions, ganttItems, holidays, modules, projects, scheduleRevisions, tasks, users } from './index'

// The database keeps the Master Schedule consistent: items, baseline revisions and the calendar.
describe.skipIf(!testDatabaseUrl)('master schedule schema (gantt_items, schedule_revisions, holidays)', () => {
  let handle: Awaited<ReturnType<typeof demoDatabase>>
  let db: typeof handle.db
  let projectA: string
  let projectB: string
  let pm: string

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

  const itemValues = (projectId: string, extra: Partial<typeof ganttItems.$inferInsert> = {}) => ({
    projectId, phase: 'Development' as const, name: 'Lead capture', baselineStart: '2026-11-02', baselineEnd: '2026-12-11', ...extra,
  })
  const addItem = (...args: Parameters<typeof itemValues>) => db.insert(ganttItems).values(itemValues(...args)).returning().then(r => r[0])
  const addRevision = (projectId: string, version: number, extra: Partial<typeof scheduleRevisions.$inferInsert> = {}) =>
    db.insert(scheduleRevisions).values({ projectId, version, reason: `Baseline v${version}`, requestedBy: pm, ...extra }).returning().then(r => r[0])
  const approved = () => ({ status: 'Approved' as const, decidedBy: pm, decidedAt: new Date() })

  beforeAll(async () => {
    handle = await demoDatabase()
    db = handle.db
    const list = await db.select({ id: projects.id }).from(projects).orderBy(projects.code).limit(2)
    ;[projectA, projectB] = list.map(p => p.id)
    pm = (await db.select({ id: users.id }).from(users).limit(1))[0].id
  })
  beforeEach(async () => {
    await db.execute(sql`truncate table gantt_items, schedule_revisions, holidays, tasks, functions, modules cascade`)
  })
  afterAll(async () => {
    await handle?.pool.end()
  })

  it('stores a baselined schedule: a milestone, an item after it and the approved revision', async () => {
    const v1 = await addRevision(projectA, 1, { ...approved(), changes: [] })
    const kickOff = await addItem(projectA, { phase: 'Requirement', name: 'Project kick-off', baselineStart: '2026-06-01', baselineEnd: '2026-06-01', isMilestone: true, actualStart: '2026-06-01', actualEnd: '2026-06-01', progressPercent: 100, baselineVersion: 1 })
    const workshops = await addItem(projectA, { phase: 'Requirement', name: 'Requirement workshops', baselineStart: '2026-06-01', baselineEnd: '2026-06-19', dependsOnId: kickOff.id, dependencyType: 'FS', baselineVersion: 1 })
    expect(v1).toMatchObject({ status: 'Approved', changes: [] })
    expect(workshops).toMatchObject({ dependsOnId: kickOff.id, dependencyType: 'FS', progressPercent: 0, isCriticalPath: false, durationDays: null })
  })

  it('links an item to a function or a task of its own project, never both', async () => {
    const [mod] = await db.insert(modules).values({ projectId: projectA, name: 'Leads' }).returning()
    const [fn] = await db.insert(functions).values({ projectId: projectA, moduleId: mod.id, functionCode: 'CRM-LD-01', name: 'Lead capture', type: 'Screen', complexity: 'Low', estimateMandays: 2, picId: pm }).returning()
    const [task] = await db.insert(tasks).values({ code: 'TSK-1', projectId: projectA, title: 'Cut-over checklist' }).returning()
    await addItem(projectA, { functionId: fn.id })
    await addItem(projectA, { phase: 'Go-Live', name: 'Cut-over', taskId: task.id })

    expect(await failure(addItem(projectA, { functionId: fn.id, taskId: task.id }))).toMatchObject({ code: '23514', constraint: 'gantt_items_one_link' })
    expect(await failure(addItem(projectB, { functionId: fn.id }))).toMatchObject({ code: '23503', constraint: 'gantt_items_function_fk' })
    expect(await failure(addItem(projectB, { taskId: task.id }))).toMatchObject({ code: '23503', constraint: 'gantt_items_task_fk' })
    // A scheduled function cannot be deleted until its item is relinked.
    expect(await failure(db.delete(functions).where(eq(functions.id, fn.id)))).toMatchObject({ code: '23503', constraint: 'gantt_items_function_fk' })
  })

  it('keeps dependencies inside the project, complete and not on the item itself', async () => {
    const a = await addItem(projectA)
    const b = await addItem(projectB)
    expect(await failure(addItem(projectA, { dependsOnId: b.id, dependencyType: 'FS' }))).toMatchObject({ code: '23503', constraint: 'gantt_items_depends_on_fk' })
    expect(await failure(addItem(projectA, { dependsOnId: a.id }))).toMatchObject({ code: '23514', constraint: 'gantt_items_dependency_complete' })
    expect(await failure(addItem(projectA, { dependencyType: 'SS' }))).toMatchObject({ code: '23514', constraint: 'gantt_items_dependency_complete' })
    expect(await failure(db.update(ganttItems).set({ dependsOnId: a.id, dependencyType: 'FF' }).where(eq(ganttItems.id, a.id)))).toMatchObject({ code: '23514', constraint: 'gantt_items_not_own_predecessor' })
    // A predecessor cannot be deleted while another item still follows it.
    await addItem(projectA, { dependsOnId: a.id, dependencyType: 'SS' })
    expect(await failure(db.delete(ganttItems).where(eq(ganttItems.id, a.id)))).toMatchObject({ code: '23503', constraint: 'gantt_items_depends_on_fk' })
  })

  it('checks dates, milestones, duration and progress', async () => {
    const cases: [Partial<typeof ganttItems.$inferInsert>, string][] = [
      [{ baselineStart: '2026-12-11', baselineEnd: '2026-11-02' }, 'gantt_items_baseline_order'],
      [{ actualEnd: '2026-11-20' }, 'gantt_items_actual_order'],
      [{ actualStart: '2026-11-20', actualEnd: '2026-11-19' }, 'gantt_items_actual_order'],
      [{ isMilestone: true }, 'gantt_items_milestone_day'],
      [{ isMilestone: true, baselineStart: '2026-12-11', baselineEnd: '2026-12-11', durationDays: 3 }, 'gantt_items_milestone_day'],
      [{ isMilestone: true, baselineStart: '2026-12-11', baselineEnd: '2026-12-11', actualStart: '2026-12-14', actualEnd: '2026-12-15', progressPercent: 100 }, 'gantt_items_milestone_day'],
      [{ durationDays: -1 }, 'gantt_items_duration'],
      [{ progressPercent: 101 }, 'gantt_items_progress_range'],
      [{ actualStart: '2026-11-02', actualEnd: '2026-12-11', progressPercent: 80 }, 'gantt_items_finished_progress'],
      [{ name: '  ' }, 'gantt_items_name_present'],
      [{ orderIndex: -1 }, 'gantt_items_order_index'],
    ]
    for (const [extra, constraint] of cases) {
      expect({ ...(await failure(addItem(projectA, extra))), extra: JSON.stringify(extra) }).toMatchObject({ code: '23514', constraint, extra: JSON.stringify(extra) })
    }
  })

  it('takes baseline dates only from a revision of the same project', async () => {
    expect(await failure(addItem(projectA, { baselineVersion: 1 }))).toMatchObject({ code: '23503', constraint: 'gantt_items_baseline_fk' })
    await addRevision(projectB, 1, approved())
    expect(await failure(addItem(projectA, { baselineVersion: 1 }))).toMatchObject({ code: '23503', constraint: 'gantt_items_baseline_fk' })
    await addRevision(projectA, 1, approved())
    expect(await addItem(projectA, { baselineVersion: 1 })).toMatchObject({ baselineVersion: 1 })
    // A draft schedule has no baseline yet.
    expect(await addItem(projectA)).toMatchObject({ baselineVersion: null })
  })

  it('numbers revisions per project, keeps one pending at a time, and records who decided', async () => {
    await addRevision(projectA, 1, approved())
    expect(await failure(addRevision(projectA, 1, approved()))).toMatchObject({ code: '23505', constraint: 'schedule_revisions_project_version_uq' })
    await addRevision(projectB, 1, approved())

    const v2 = await addRevision(projectA, 2, { changes: [{ itemId: 'x', name: 'SIT cycle 1', from: { start: '2026-11-09', end: '2026-11-27' }, to: { start: '2026-11-16', end: '2026-12-04' } }] })
    expect(v2).toMatchObject({ status: 'Pending', decidedBy: null, decidedAt: null })
    expect(await failure(addRevision(projectA, 3))).toMatchObject({ code: '23505', constraint: 'schedule_revisions_one_pending_uq' })

    expect(await failure(db.update(scheduleRevisions).set({ status: 'Rejected' }).where(eq(scheduleRevisions.id, v2.id)))).toMatchObject({ code: '23514', constraint: 'schedule_revisions_decision' })
    expect(await failure(addRevision(projectB, 2, { decidedBy: pm }))).toMatchObject({ code: '23514', constraint: 'schedule_revisions_decision' })
    expect(await failure(addRevision(projectB, 2, { reason: ' ' }))).toMatchObject({ code: '23514', constraint: 'schedule_revisions_reason_present' })
    expect(await failure(addRevision(projectB, 0))).toMatchObject({ code: '23514', constraint: 'schedule_revisions_version' })
    expect(await failure(addRevision(projectB, 2, { changes: { itemId: 'x' } }))).toMatchObject({ code: '23514', constraint: 'schedule_revisions_changes_array' })

    await db.update(scheduleRevisions).set({ status: 'Rejected', decidedBy: pm, decidedAt: new Date(), decisionNote: 'SIT stays as planned' }).where(eq(scheduleRevisions.id, v2.id))
    expect(await addRevision(projectA, 3)).toMatchObject({ status: 'Pending' })
  })

  it('keeps one company calendar and one per project, with national holidays company-wide', async () => {
    await db.insert(holidays).values({ holidayDate: '2026-12-25', name: 'Hari Raya Natal' })
    expect(await failure(db.insert(holidays).values({ holidayDate: '2026-12-25', name: 'Natal' }))).toMatchObject({ code: '23505', constraint: 'holidays_company_date_uq' })
    await db.insert(holidays).values({ holidayDate: '2026-12-25', name: 'Site closed', isNational: false, projectId: projectA })
    expect(await failure(db.insert(holidays).values({ holidayDate: '2026-12-25', name: 'Again', isNational: false, projectId: projectA }))).toMatchObject({ code: '23505', constraint: 'holidays_project_date_uq' })
    expect(await failure(db.insert(holidays).values({ holidayDate: '2026-12-26', name: 'Cuti bersama', projectId: projectA }))).toMatchObject({ code: '23514', constraint: 'holidays_national_company_wide' })
    expect(await failure(db.insert(holidays).values({ holidayDate: '2026-12-31', name: '' }))).toMatchObject({ code: '23514', constraint: 'holidays_name_present' })
  })

  it('removes the schedule, its revisions and project days off with the project', async () => {
    await addRevision(projectA, 1, approved())
    const first = await addItem(projectA, { baselineVersion: 1 })
    await addItem(projectA, { dependsOnId: first.id, dependencyType: 'FS', baselineVersion: 1 })
    await db.insert(holidays).values([{ holidayDate: '2026-12-24', name: 'Cuti bersama', isNational: false }, { holidayDate: '2026-12-28', name: 'Site closed', isNational: false, projectId: projectA }])

    await db.transaction(async tx => {
      await tx.delete(projects).where(eq(projects.id, projectA))
      const [left] = await tx.select({ n: sql<number>`(select count(*) from gantt_items) + (select count(*) from schedule_revisions) + (select count(*) from holidays where project_id is not null)` }).from(sql`(select 1) one`)
      const [company] = await tx.select({ n: sql<number>`count(*)` }).from(holidays)
      expect(Number(left.n)).toBe(0)
      expect(Number(company.n)).toBe(1)
      tx.rollback()
    }).catch(error => {
      if (!String(error?.message).includes('Rollback')) throw error
    })
  })
})
