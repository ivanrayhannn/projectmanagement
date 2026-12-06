import { asc, count, eq, sql } from 'drizzle-orm'
import type { Db } from '../../db/client'
import { projectCategory, projectStatus, projects, users } from '../../db/schema'

type Category = (typeof projectCategory.enumValues)[number]
type Status = (typeof projectStatus.enumValues)[number]

export type FilterOptions = {
  categories: { value: 'all' | Category; count: number }[]
  statuses: { value: Status; count: number }[]
  pics: { id: string; name: string; count: number }[]
}

/**
 * The choices of the Portfolio Dashboard filter bar, each with how many projects it holds across
 * the whole portfolio, as the dashboard's category tabs count them. Every category and status is
 * listed, also at 0, in the enum's order; labels stay in the UI. PICs are the people who own at
 * least one project, by name.
 */
export function filterOptions(
  byCategory: { value: Category; count: number }[],
  byStatus: { value: Status; count: number }[],
  pics: FilterOptions['pics'],
): FilterOptions {
  const tally = <T extends string>(values: readonly T[], rows: { value: T; count: number }[]) =>
    values.map(value => ({ value, count: rows.find(r => r.value === value)?.count ?? 0 }))
  const categories = tally(projectCategory.enumValues, byCategory)
  return {
    categories: [{ value: 'all', count: categories.reduce((sum, c) => sum + c.count, 0) }, ...categories],
    statuses: tally(projectStatus.enumValues, byStatus),
    pics,
  }
}

export async function loadFilterOptions(db: Db): Promise<{ data: FilterOptions }> {
  const [byCategory, byStatus, pics] = await Promise.all([
    db.select({ value: projects.category, count: count() }).from(projects).groupBy(projects.category),
    db.select({ value: projects.status, count: count() }).from(projects).groupBy(projects.status),
    db
      .select({ id: users.id, name: users.name, count: count() })
      .from(projects)
      .innerJoin(users, eq(users.id, projects.picId))
      .groupBy(users.id, users.name)
      .orderBy(asc(sql`lower(${users.name})`), asc(users.id)),
  ])
  return { data: filterOptions(byCategory, byStatus, pics) }
}
