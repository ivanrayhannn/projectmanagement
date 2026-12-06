import { and, eq, sql } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { demoDatabase, testDatabaseUrl } from '../test/database'
import { functions, ganttItems, projects, scheduleRevisions, users } from './schema'

// The demo seed puts the prototype's Master Schedule (src/data/schedule.js) into the new tables.
describe.skipIf(!testDatabaseUrl)('demo portfolio: Master Schedule', () => {
  let handle: Awaited<ReturnType<typeof demoDatabase>>
  let db: typeof handle.db
  let crm: string

  beforeAll(async () => {
    handle = await demoDatabase()
    db = handle.db
    crm = (await db.select({ id: projects.id }).from(projects).where(eq(projects.code, 'CRM-P2')))[0].id
  })
  afterAll(async () => {
    await handle?.pool.end()
  })

  const item = async (name: string) => (await db.select().from(ganttItems).where(and(eq(ganttItems.projectId, crm), eq(ganttItems.name, name))))[0]

  it('loads the CRM schedule on baseline v1, approved by its PM', async () => {
    const rows = await db.select().from(ganttItems).where(eq(ganttItems.projectId, crm))
    expect(rows).toHaveLength(24)
    expect(rows.filter(r => r.isMilestone)).toHaveLength(8)
    expect(new Set(rows.map(r => r.baselineVersion))).toEqual(new Set([1]))

    const [v1] = await db
      .select({ version: scheduleRevisions.version, status: scheduleRevisions.status, decidedBy: users.name })
      .from(scheduleRevisions)
      .innerJoin(users, eq(users.id, scheduleRevisions.decidedBy))
      .where(eq(scheduleRevisions.projectId, crm))
    expect(v1).toEqual({ version: 1, status: 'Approved', decidedBy: 'Rangga Aditama' })
  })

  it('keeps predecessors, dependency types and function links', async () => {
    const kickOff = await item('Project kick-off')
    expect(await item('Requirement workshops')).toMatchObject({ dependsOnId: kickOff.id, dependencyType: 'FS' })
    const fsd = await item('FSD & UISS')
    expect(await item('TSD & data model')).toMatchObject({ dependsOnId: fsd.id, dependencyType: 'SS' })
    expect(await item('Hypercare exit & handover')).toMatchObject({ dependencyType: 'FF' })

    const lead = await item('Lead capture')
    const [fn] = await db.select({ code: functions.functionCode }).from(functions).where(eq(functions.id, lead.functionId!))
    expect(fn.code).toBe('CRM-LD-01')
  })

  it('marks the critical path the Master Schedule screen shows', async () => {
    const [{ n }] = await db.select({ n: sql<number>`count(*)::int` }).from(ganttItems).where(and(eq(ganttItems.projectId, crm), eq(ganttItems.isCriticalPath, true)))
    expect(n).toBe(8)
  })

  it('leaves projects without a schedule empty', async () => {
    const [{ n }] = await db.select({ n: sql<number>`count(*)::int` }).from(ganttItems).where(sql`${ganttItems.projectId} <> ${crm}`)
    expect(n).toBe(0)
  })
})
