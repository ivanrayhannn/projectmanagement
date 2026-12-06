// Loads the prototype's demo portfolio (src/data) into an empty database, so the API and the
// dashboard can be built against the same projects the clickable prototype shows.
// Demo data only: people get example.com addresses. Refuses to run on a database that already
// has projects unless --reset is given, which empties the portfolio tables first.
// Usage: npm run db:seed [-- --reset]
import { sql } from 'drizzle-orm'
import { PERIODS, PROJECTS, TODAY_INDEX } from '../../src/data/portfolio.js'
import { TEAM } from '../../src/data/team.js'
import { actualSeries, planSeries } from '../../src/pages/portfolio-dashboard/SCurve.jsx'
import { createDb } from './client'
import { projectMembers, projectProgressSnapshots, projectRecoveryActions, projects, users } from './schema'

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
    // Task counts exist only for the current week in the prototype.
    tasksTotal: week === TODAY_INDEX ? project.tasks : 0,
    tasksOverdue: week === TODAY_INDEX ? project.overdue : 0,
  }))
}

const reset = process.argv.includes('--reset')
const { db, pool } = createDb()
try {
  await db.transaction(async tx => {
    const [{ count }] = await tx.select({ count: sql<number>`count(*)::int` }).from(projects)
    if (count > 0 && !reset) throw new Error(`The database already has ${count} projects. Run with --reset to replace the portfolio with the demo data.`)
    if (reset) await tx.execute(sql`truncate table project_recovery_actions, project_progress_snapshots, project_members, projects, users restart identity cascade`)

    const people = await tx
      .insert(users)
      .values(demoPeople().map(p => ({ name: p.name, email: `${slug(p.name)}@example.com`, jobTitle: p.jobTitle, globalRole: p.role, company: 'DX Team' })))
      .returning({ id: users.id, name: users.name })
    const userId = (name: string) => people.find(u => u.name === name)!.id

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
    }
    console.log(`Seeded ${people.length} people, ${PROJECTS.length} projects and ${(TODAY_INDEX + 1) * PROJECTS.length} weekly snapshots (${PERIODS[0]} to ${PERIODS[TODAY_INDEX]}).`)
  })
} catch (error) {
  // Nothing was written: the whole seed runs in one transaction.
  console.error(`Seed failed, nothing was written. ${error instanceof Error ? error.message : error}`)
  process.exitCode = 1
} finally {
  await pool.end()
}
