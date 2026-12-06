import { eq, sql } from 'drizzle-orm'
import { z } from 'zod'
import type { Db } from '../../db/client'
import { projects } from '../../db/schema'
import { jakartaToday } from './scope'

/** Query of GET /api/portfolio/projects/{id}/s-curve. */
export const sCurveQuery = z.object({
  weeks: z.coerce.number({ message: 'Use a whole number.' }).int({ message: 'Use a whole number.' }).min(1, { message: 'Use 1 to 52 weeks.' }).max(52, { message: 'Use 1 to 52 weeks.' }).default(10),
  asOf: z.iso.date({ message: 'Use a date like 2026-11-26.' }).optional(),
})
export type SCurveQuery = z.infer<typeof sCurveQuery>

export const projectId = z.uuid({ message: 'Use the project id.' })

export type SCurvePoint = {
  /** ISO week of the window's last day, e.g. 2026-W48. */
  week: string
  /** The seven days the point covers, both inclusive; the last window ends on asOf. */
  from: string
  to: string
  /** Cumulative plan and actual % from the latest snapshot in the window; null when none was taken. */
  plan: number | null
  actual: number | null
  snapshotDate: string | null
}

export type SCurve = {
  data: { project: { id: string; code: string; name: string }; points: SCurvePoint[] }
  meta: { asOf: string; weeks: number }
}

/**
 * Weekly plan vs actual of one project for the dashboard S-curve: one point per seven-day window,
 * oldest first, the last window ending on asOf. Each point takes the latest snapshot inside its
 * window. Weeks after asOf are not returned: their plan comes from the baseline schedule, not
 * from snapshots. Returns null when the project does not exist.
 */
export async function loadProjectSCurve(db: Db, id: string, query: SCurveQuery, { today = jakartaToday() } = {}): Promise<SCurve | null> {
  const asOf = query.asOf ?? today
  const [project] = await db.select({ id: projects.id, code: projects.code, name: projects.name }).from(projects).where(eq(projects.id, id))
  if (!project) return null

  const result = await db.execute<{ week: string; from: string; to: string; plan: string | null; actual: string | null; snapshot_date: string | null }>(sql`
    select
      to_char(w.week_end, 'IYYY-"W"IW') as week,
      to_char(w.week_end - 6, 'YYYY-MM-DD') as "from",
      to_char(w.week_end, 'YYYY-MM-DD') as "to",
      s.plan_percent as plan,
      s.actual_percent as actual,
      to_char(s.snapshot_date, 'YYYY-MM-DD') as snapshot_date
    from (
      select (${asOf}::date - (n * 7)) as week_end
      from generate_series(0, ${query.weeks - 1}) as n
    ) w
    left join lateral (
      select plan_percent, actual_percent, snapshot_date
      from project_progress_snapshots
      where project_id = ${id} and snapshot_date between w.week_end - 6 and w.week_end
      order by snapshot_date desc
      limit 1
    ) s on true
    order by w.week_end
  `)

  const num = (v: string | null) => (v == null ? null : Number(v))
  return {
    data: {
      project,
      points: result.rows.map(r => ({ week: r.week, from: r.from, to: r.to, plan: num(r.plan), actual: num(r.actual), snapshotDate: r.snapshot_date })),
    },
    meta: { asOf, weeks: query.weeks },
  }
}
