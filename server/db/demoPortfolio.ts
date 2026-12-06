// The prototype's demo portfolio (src/data) as database rows, so the API and the dashboard can
// be built against the same projects the clickable prototype shows. Demo data only: people get
// example.com addresses. Used by npm run db:seed and by the API tests.
import { randomUUID } from 'node:crypto'
import { eq, sql } from 'drizzle-orm'
import { PERIODS, PROJECTS, TODAY_INDEX } from '../../src/data/portfolio.js'
import { FUNCTIONS, MODULES } from '../../src/data/functions.js'
import { SCHEDULE_ITEMS, SCHEDULE_REVISIONS } from '../../src/data/schedule.js'
import { buildSchedule } from '../../src/lib/schedule.js'
import { TEAM } from '../../src/data/team.js'
import { actualSeries, planSeries } from '../../src/pages/portfolio-dashboard/SCurve.jsx'
import { rollUpProject } from '../domain/progress/rollup'
import type { Db } from './client'
import { functions, ganttItems, modules, projectMembers, projectProgressSnapshots, projectRecoveryActions, projects, scheduleRevisions, users } from './schema'

// The prototype's "today" (store/db.js) and its weekly S-curve periods ending this week.
const TODAY = '2026-11-26'

type DemoProject = (typeof PROJECTS)[number] & { recovery?: string[] }

const slug = (name: string) => name.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '.').replace(/^\.|\.$/g, '')

function addDays(iso: string, days: number): string {
  const d = new Date(iso + 'T00:00:00Z')
  d.setUTCDate(d.getUTCDate() + days)
  return d.toISOString().slice(0, 10)
}

// PICs named on projects but missing from the team list become PM users too.
function demoPeople() {
  const people = TEAM.map(m => ({ name: m.name, jobTitle: m.role, role: m.role === 'Project Manager' ? 'pm' : 'member' }) as const)
  for (const p of PROJECTS) {
    if (!people.some(m => m.name === p.pic)) people.push({ name: p.pic, jobTitle: 'Project Manager', role: 'pm' })
  }
  return people
}

// One snapshot per S-curve week up to today: the same plan and actual curves the dashboard draws.
function snapshotsFor(project: DemoProject) {
  const plan = planSeries(project.plan)
  const actual = actualSeries(project.scurve, project.actual)
  return actual.map((value, week) => ({
    snapshotDate: week === TODAY_INDEX ? TODAY : addDays(TODAY, (week - TODAY_INDEX) * 7),
    planPercent: plan[week],
    actualPercent: value,
    // The prototype has task counts for the current week only; earlier weeks are not recorded.
    tasksTotal: week === TODAY_INDEX ? project.tasks : null,
    tasksOverdue: week === TODAY_INDEX ? project.overdue : null,
  }))
}

type DemoFunction = (typeof FUNCTIONS)[number]

// The Function List of one project. Leaves keep the figures the prototype gives them; parents
// (functions with sub-functions, modules, the project) are then rolled up by the same code the API
// uses (PRD rule 1), so a parent's own man-day estimate stays 0.
async function seedFunctionList(tx: Tx, projectKey: string, projectId: string, userId: (name: string) => string) {
  const parentIds = new Set(FUNCTIONS.map(f => f.parentId).filter(Boolean))
  const memberName = (id: string) => TEAM.find(m => m.id === id)!.name

  const moduleIds = new Map<string, string>()
  for (const m of MODULES.filter(m => m.projectId === projectKey)) {
    const [row] = await tx
      .insert(modules)
      .values({ projectId, name: m.name, description: m.description, orderIndex: m.order })
      .returning({ id: modules.id })
    moduleIds.set(m.id, row.id)
  }
  const functionIds = new Map<string, string>()
  const own = FUNCTIONS.filter(f => f.projectId === projectKey) as DemoFunction[]
  // Parents first, so sub-functions can point at them.
  for (const f of [...own.filter(f => !f.parentId), ...own.filter(f => f.parentId)]) {
    const doc = f.doc as { kind: 'FSD' | 'UISS' | 'TSD'; name: string; version: string } | null
    const [row] = await tx
      .insert(functions)
      .values({
        projectId,
        moduleId: moduleIds.get(f.moduleId)!,
        parentFunctionId: f.parentId ? functionIds.get(f.parentId)! : null,
        functionCode: f.code,
        name: f.name,
        description: f.description || null,
        type: f.type as 'Screen' | 'Report' | 'Batch' | 'Interface',
        complexity: f.complexity as 'Low' | 'Medium' | 'High',
        estimateMandays: f.mandays,
        picId: userId(memberName(f.pic)),
        status: parentIds.has(f.id) ? 'not-started' : (f.status as 'not-started' | 'in-progress' | 'in-review' | 'done'),
        progressPercent: parentIds.has(f.id) ? 0 : f.progress,
        docKind: doc?.kind ?? null,
        docName: doc?.name ?? null,
        docVersion: doc?.version ?? null,
      })
      .returning({ id: functions.id })
    functionIds.set(f.id, row.id)
  }
  if (functionIds.size) await rollUpProject(tx, projectId)
  return { modules: moduleIds.size, functionIds }
}

type DemoItem = (typeof SCHEDULE_ITEMS)[number] & { durationDays?: number | null }
type DemoRevision = (typeof SCHEDULE_REVISIONS)[number]
type DemoChange = { itemId: string; name: string; from: { start: string; end: string }; to: { start: string; end: string } }

// The Master Schedule of one project and its baseline revisions. Revisions go in first, since an
// item names the revision its baseline comes from; items get their ids up front so predecessors
// and revision changes can point at them, and go in as one statement. is_critical_path is worked
// out by the prototype's own schedule maths, with linked items taking their function's roll-up.
async function seedSchedule(tx: Tx, projectKey: string, projectId: string, userId: (name: string) => string, functionIds: Map<string, string>) {
  const items = (SCHEDULE_ITEMS as DemoItem[]).filter(i => i.projectId === projectKey)
  const revisions = (SCHEDULE_REVISIONS as DemoRevision[]).filter(r => r.projectId === projectKey)
  if (!items.length && !revisions.length) return { items: 0, revisions: 0 }

  const itemIds = new Map(items.map(i => [i.id, randomUUID()]))
  for (const r of revisions) {
    const decided = r.status !== 'Pending'
    await tx.insert(scheduleRevisions).values({
      projectId,
      version: r.version,
      reason: r.reason,
      status: r.status as 'Pending' | 'Approved' | 'Rejected',
      changes: (r.changes as DemoChange[]).map(c => ({ ...c, itemId: itemIds.get(c.itemId) ?? c.itemId })),
      // The prototype keeps dates only: the start of that day in Jakarta time.
      requestedBy: userId(r.requestedBy),
      requestedAt: new Date(r.requestedAt + 'T00:00:00+07:00'),
      decidedBy: decided ? userId(r.approvedBy) : null,
      decidedAt: decided ? new Date(r.approvedAt + 'T00:00:00+07:00') : null,
      decisionNote: r.decisionNote || null,
    })
  }

  const rolled = await tx.select({ id: functions.id, progress: functions.progressPercent }).from(functions).where(eq(functions.projectId, projectId))
  const progressById = new Map(rolled.map(f => [f.id, f.progress]))
  const progressOf = (item: DemoItem) => (item.functionId ? progressById.get(functionIds.get(item.functionId)!) ?? 0 : item.progress)
  const critical = new Set(buildSchedule(items, progressOf).rows.filter((r: { critical: boolean }) => r.critical).map((r: { id: string }) => r.id))

  if (items.length) {
    await tx.insert(ganttItems).values(
      items.map((item, i) => ({
        id: itemIds.get(item.id)!,
        projectId,
        phase: item.phase as (typeof ganttItems.$inferInsert)['phase'],
        name: item.name,
        orderIndex: i,
        functionId: item.functionId ? functionIds.get(item.functionId)! : null,
        baselineStart: item.baselineStart,
        baselineEnd: item.baselineEnd,
        actualStart: item.actualStart,
        actualEnd: item.actualEnd,
        durationDays: item.durationDays ?? null,
        // A linked item takes its progress from the function; only unlinked items keep their own.
        progressPercent: item.functionId ? 0 : item.progress,
        isMilestone: item.isMilestone,
        dependsOnId: item.dependsOn ? itemIds.get(item.dependsOn)! : null,
        dependencyType: item.dependencyType as 'FS' | 'SS' | 'FF' | null,
        isCriticalPath: critical.has(item.id),
        baselineVersion: item.baselineVersion,
      })),
    )
  }
  return { items: items.length, revisions: revisions.length }
}

type Tx = Parameters<Parameters<Db['transaction']>[0]>[0]

/**
 * Loads the demo portfolio in one transaction. Refuses a database that already has projects
 * unless reset is set, which empties the portfolio tables first (and, by cascade, the modules,
 * functions, tasks, schedule items, baseline revisions and holidays that hang off them).
 */
export async function seedDemoPortfolio(db: Db, { reset = false } = {}) {
  return db.transaction(async tx => {
    const [{ count }] = await tx.select({ count: sql<number>`count(*)::int` }).from(projects)
    if (count > 0 && !reset) throw new Error(`The database already has ${count} projects. Run with --reset to replace the portfolio with the demo data.`)
    if (reset) await tx.execute(sql`truncate table project_recovery_actions, project_progress_snapshots, project_members, projects, users restart identity cascade`)

    const people = await tx
      .insert(users)
      .values(demoPeople().map(p => ({ name: p.name, email: `${slug(p.name)}@example.com`, jobTitle: p.jobTitle, globalRole: p.role, company: 'DX Team' })))
      .returning({ id: users.id, name: users.name })
    const userId = (name: string) => people.find(u => u.name === name)!.id

    let moduleCount = 0
    let functionCount = 0
    let itemCount = 0
    let revisionCount = 0
    for (const p of PROJECTS as DemoProject[]) {
      const [row] = await tx
        .insert(projects)
        .values({
          code: p.code,
          name: p.name,
          methodology: p.method as 'Waterfall' | 'Agile' | 'Hybrid',
          category: p.category as 'after-order' | 'before-order' | 'cr',
          status: p.status as 'on-track' | 'at-risk' | 'delayed' | 'closed',
          statusNote: p.note,
          picId: userId(p.pic),
          startDate: p.start,
          targetGoLive: p.target,
          progressPercent: p.actual,
        })
        .returning({ id: projects.id })
      await tx.insert(projectMembers).values({ projectId: row.id, userId: userId(p.pic), projectRole: 'pm' })
      await tx.insert(projectProgressSnapshots).values(snapshotsFor(p).map(s => ({ ...s, projectId: row.id })))
      if (p.recovery?.length) {
        await tx.insert(projectRecoveryActions).values(p.recovery.map((action, i) => ({ projectId: row.id, orderIndex: i + 1, action })))
      }
      const list = await seedFunctionList(tx, p.id, row.id, userId)
      moduleCount += list.modules
      functionCount += list.functionIds.size
      const schedule = await seedSchedule(tx, p.id, row.id, userId, list.functionIds)
      itemCount += schedule.items
      revisionCount += schedule.revisions
    }
    return {
      people: people.length,
      projects: PROJECTS.length,
      snapshots: (TODAY_INDEX + 1) * PROJECTS.length,
      modules: moduleCount,
      functions: functionCount,
      scheduleItems: itemCount,
      scheduleRevisions: revisionCount,
    }
  })
}

export const DEMO_PERIOD = `${PERIODS[0]} to ${PERIODS[TODAY_INDEX]}`
