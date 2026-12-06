// The prototype's demo portfolio (src/data) as database rows, so the API and the dashboard can
// be built against the same projects the clickable prototype shows. Demo data only: people get
// example.com addresses. Used by npm run db:seed and by the API tests.
import { sql } from 'drizzle-orm'
import { PERIODS, PROJECTS, TODAY_INDEX } from '../../src/data/portfolio.js'
import { FUNCTIONS, MODULES } from '../../src/data/functions.js'
import { TEAM } from '../../src/data/team.js'
import { buildFunctionTree } from '../../src/lib/functionTree.js'
import { actualSeries, planSeries } from '../../src/pages/portfolio-dashboard/SCurve.jsx'
import type { Db } from './client'
import { functions, modules, projectMembers, projectProgressSnapshots, projectRecoveryActions, projects, users } from './schema'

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

/**
 * Loads the demo portfolio in one transaction. Refuses a database that already has projects
 * unless reset is set, which empties the portfolio tables first (and, by cascade, the modules,
 * functions and tasks that hang off them).
 */
type DemoFunction = (typeof FUNCTIONS)[number]
type FunctionNode = { id: string; mandays: number; progress: number; children: FunctionNode[] }

// The Function List of one project. Parents (modules, functions with sub-functions) store their
// rolled-up progress, as the domain layer keeps it; their own man-day estimate stays 0.
async function seedFunctionList(tx: Tx, projectKey: string, projectId: string, userId: (name: string) => string) {
  const tree = buildFunctionTree(MODULES, FUNCTIONS, projectKey) as { modules: (FunctionNode & { id: string })[] }
  const rolled = new Map<string, number>()
  const walk = (node: FunctionNode) => {
    if (node.children.length) rolled.set(node.id, node.progress)
    node.children.forEach(walk)
  }
  tree.modules.forEach(walk)
  const memberName = (id: string) => TEAM.find(m => m.id === id)!.name

  const moduleIds = new Map<string, string>()
  for (const m of MODULES.filter(m => m.projectId === projectKey)) {
    const [row] = await tx
      .insert(modules)
      .values({ projectId, name: m.name, description: m.description, orderIndex: m.order, progressPercent: rolled.get(m.id) ?? 0 })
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
        status: f.status as 'not-started' | 'in-progress' | 'in-review' | 'done',
        progressPercent: rolled.get(f.id) ?? f.progress,
        docKind: doc?.kind ?? null,
        docName: doc?.name ?? null,
        docVersion: doc?.version ?? null,
      })
      .returning({ id: functions.id })
    functionIds.set(f.id, row.id)
  }
  return { modules: moduleIds.size, functions: functionIds.size }
}

type Tx = Parameters<Parameters<Db['transaction']>[0]>[0]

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
      functionCount += list.functions
    }
    return { people: people.length, projects: PROJECTS.length, snapshots: (TODAY_INDEX + 1) * PROJECTS.length, modules: moduleCount, functions: functionCount }
  })
}

export const DEMO_PERIOD = `${PERIODS[0]} to ${PERIODS[TODAY_INDEX]}`
