import { and, asc, desc, eq, ilike, inArray, or, sql, type SQL } from 'drizzle-orm'
import type { Db } from '../../db/client'
import { projectProgressSnapshots, projectRecoveryActions, projects, users } from '../../db/schema'
import type { ProjectListQuery } from './projectQuery'

export type PortfolioProject = {
  id: string
  code: string
  name: string
  methodology: 'Waterfall' | 'Agile' | 'Hybrid'
  category: 'after-order' | 'before-order' | 'cr'
  status: 'on-track' | 'at-risk' | 'delayed' | 'closed'
  statusNote: string | null
  pic: { id: string; name: string }
  startDate: string
  targetGoLive: string
  /** Plan % at the snapshot; null when the project has no snapshot yet. */
  plan: number | null
  /** Actual %: the snapshot's, or the project's own progress when there is no snapshot. */
  actual: number
  /** actual - plan in points; negative is behind plan. */
  gap: number | null
  tasks: number
  overdue: number
  snapshotDate: string | null
  recovery: { order: number; action: string; isDone: boolean }[]
}

export type ProjectList = {
  data: PortfolioProject[]
  meta: { total: number; limit: number; offset: number; asOf: string; sort: string }
}

/** Today in Asia/Jakarta (WIB), the business calendar of the PRD. */
export function jakartaToday(now = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(now)
}

// LIKE wildcards in the search text match literally.
const escapeLike = (text: string) => text.replace(/[\\%_]/g, c => '\\' + c)

/**
 * Projects of the portfolio with the figures of their latest snapshot on or before `asOf`,
 * filtered, sorted and paged as the dashboard table asks. Ties fall back to go-live, then name,
 * so the order never depends on insertion order.
 */
export async function listPortfolioProjects(db: Db, query: ProjectListQuery, { today = jakartaToday() } = {}): Promise<ProjectList> {
  const asOf = query.asOf ?? today

  // Latest snapshot per project on or before asOf.
  const latest = db
    .selectDistinctOn([projectProgressSnapshots.projectId], {
      projectId: projectProgressSnapshots.projectId,
      snapshotDate: projectProgressSnapshots.snapshotDate,
      plan: projectProgressSnapshots.planPercent,
      actual: projectProgressSnapshots.actualPercent,
      tasks: projectProgressSnapshots.tasksTotal,
      overdue: projectProgressSnapshots.tasksOverdue,
    })
    .from(projectProgressSnapshots)
    .where(sql`${projectProgressSnapshots.snapshotDate} <= ${asOf}`)
    .orderBy(projectProgressSnapshots.projectId, desc(projectProgressSnapshots.snapshotDate))
    .as('latest')

  const filters: SQL[] = []
  if (query.category !== 'all') filters.push(eq(projects.category, query.category))
  if (query.status) filters.push(eq(projects.status, query.status))
  if (query.pic) filters.push(eq(projects.picId, query.pic))
  if (query.q) {
    const needle = `%${escapeLike(query.q)}%`
    filters.push(or(ilike(projects.name, needle), ilike(projects.code, needle), ilike(users.name, needle))!)
  }
  const where = filters.length ? and(...filters) : undefined

  const actual = sql<number>`coalesce(${latest.actual}, ${projects.progressPercent})`
  const gap = sql<number>`${actual} - ${latest.plan}`
  // Most severe first; closed projects last.
  const statusRank = sql<number>`case ${projects.status} when 'delayed' then 0 when 'at-risk' then 1 when 'on-track' then 2 else 3 end`
  const dir = query.sort.dir === 'asc' ? asc : desc
  // Case-insensitive, like the dashboard's localeCompare, whatever the database collation.
  const byName = sql`lower(${projects.name})`
  const primary: Record<typeof query.sort.key, SQL[]> = {
    status: [dir(statusRank)],
    name: [dir(byName)],
    // Actual %, then the gap (further behind plan first among equals).
    progress: [dir(actual), dir(sql`coalesce(${gap}, 0)`)],
    target: [dir(projects.targetGoLive)],
    overdue: [dir(sql`coalesce(${latest.overdue}, 0)`)],
  }

  const rows = await db
    .select({
      id: projects.id,
      code: projects.code,
      name: projects.name,
      methodology: projects.methodology,
      category: projects.category,
      status: projects.status,
      statusNote: projects.statusNote,
      picId: users.id,
      picName: users.name,
      startDate: projects.startDate,
      targetGoLive: projects.targetGoLive,
      plan: latest.plan,
      actual: sql<string>`${actual}`,
      tasks: latest.tasks,
      overdue: latest.overdue,
      snapshotDate: latest.snapshotDate,
      total: sql<number>`count(*) over ()`.mapWith(Number),
    })
    .from(projects)
    .innerJoin(users, eq(users.id, projects.picId))
    .leftJoin(latest, eq(latest.projectId, projects.id))
    .where(where)
    .orderBy(...primary[query.sort.key], asc(projects.targetGoLive), asc(byName), asc(projects.id))
    .limit(query.limit)
    .offset(query.offset)

  const ids = rows.map(r => r.id)
  const actions = ids.length
    ? await db
        .select()
        .from(projectRecoveryActions)
        .where(inArray(projectRecoveryActions.projectId, ids))
        .orderBy(projectRecoveryActions.projectId, projectRecoveryActions.orderIndex)
    : []

  // The window count is missing when the page is past the end; count then.
  const total = rows[0]?.total ?? (query.offset > 0 ? await countProjects(db, where) : 0)

  return {
    data: rows.map(r => {
      const plan = r.plan == null ? null : Number(r.plan)
      const actualPct = Number(r.actual)
      return {
        id: r.id,
        code: r.code,
        name: r.name,
        methodology: r.methodology,
        category: r.category,
        status: r.status,
        statusNote: r.statusNote,
        pic: { id: r.picId, name: r.picName },
        startDate: r.startDate,
        targetGoLive: r.targetGoLive,
        plan,
        actual: actualPct,
        gap: plan == null ? null : Math.round((actualPct - plan) * 100) / 100,
        tasks: r.tasks ?? 0,
        overdue: r.overdue ?? 0,
        snapshotDate: r.snapshotDate,
        recovery: actions.filter(a => a.projectId === r.id).map(a => ({ order: a.orderIndex, action: a.action, isDone: a.isDone })),
      }
    }),
    meta: { total, limit: query.limit, offset: query.offset, asOf, sort: `${query.sort.key}-${query.sort.dir}` },
  }
}

async function countProjects(db: Db, where: SQL | undefined) {
  const [row] = await db
    .select({ n: sql<number>`count(*)`.mapWith(Number) })
    .from(projects)
    .innerJoin(users, eq(users.id, projects.picId))
    .where(where)
  return row.n
}
