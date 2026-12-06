import { and, desc, eq, ilike, or, sql, type SQL } from 'drizzle-orm'
import type { Db } from '../../db/client'
import { projectProgressSnapshots, projects, users } from '../../db/schema'
import type { PortfolioFilters } from './projectQuery'

/** Today in Asia/Jakarta (WIB), the business calendar of the PRD. */
export function jakartaToday(now = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(now)
}

export function addDays(iso: string, days: number): string {
  const d = new Date(iso + 'T00:00:00Z')
  d.setUTCDate(d.getUTCDate() + days)
  return d.toISOString().slice(0, 10)
}

// LIKE wildcards in the search text match literally.
const escapeLike = (text: string) => text.replace(/[\\%_]/g, c => '\\' + c)

/** WHERE clause for the filters. Needs projects joined with users (the PIC) for the text search. */
export function projectScope(filters: PortfolioFilters): SQL | undefined {
  const where: SQL[] = []
  if (filters.category !== 'all') where.push(eq(projects.category, filters.category))
  if (filters.status) where.push(eq(projects.status, filters.status))
  if (filters.pic) where.push(eq(projects.picId, filters.pic))
  if (filters.q) {
    const needle = `%${escapeLike(filters.q)}%`
    where.push(or(ilike(projects.name, needle), ilike(projects.code, needle), ilike(users.name, needle))!)
  }
  return where.length ? and(...where) : undefined
}

/** Subquery: each project's latest snapshot on or before `date`. */
export function latestSnapshots(db: Db, date: string, alias: string) {
  return db
    .selectDistinctOn([projectProgressSnapshots.projectId], {
      projectId: projectProgressSnapshots.projectId,
      snapshotDate: projectProgressSnapshots.snapshotDate,
      plan: projectProgressSnapshots.planPercent,
      actual: projectProgressSnapshots.actualPercent,
      tasks: projectProgressSnapshots.tasksTotal,
      overdue: projectProgressSnapshots.tasksOverdue,
    })
    .from(projectProgressSnapshots)
    .where(sql`${projectProgressSnapshots.snapshotDate} <= ${date}`)
    .orderBy(projectProgressSnapshots.projectId, desc(projectProgressSnapshots.snapshotDate))
    .as(alias)
}
