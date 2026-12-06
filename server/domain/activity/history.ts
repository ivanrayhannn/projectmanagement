import { and, count, desc, eq, inArray, sql, type SQL } from 'drizzle-orm'
import { z } from 'zod'
import type { Db } from '../../db/client'
import { activityLogs, tasks, users } from '../../db/schema'

// The activity history of an issue (src/components/records/ActivityTimeline.jsx): every change the
// task detail endpoints wrote to activity_logs, newest first, grouped by day in WIB. The screen's
// "Show" filter picks a group of kinds and a person; each list keeps every group and person the
// issue has, with a count that follows the other filter (0 included). Older entries come a page at a
// time: `before` is the id of the last entry shown.

/** The screen's filter groups, in its order, and the logged actions in each. */
export const HISTORY_GROUPS = [
  { id: 'status', label: 'Status', actions: ['status', 'refused'] },
  { id: 'fields', label: 'Fields and description', actions: ['field', 'description'] },
  { id: 'criteria', label: 'Acceptance criteria', actions: ['criteria'] },
  { id: 'files', label: 'Files', actions: ['attachment'] },
  { id: 'links', label: 'Linked issues', actions: ['link'] },
  { id: 'comments', label: 'Comments', actions: ['comment'] },
  { id: 'work', label: 'Work log', actions: ['work'] },
] as const
type GroupId = (typeof HISTORY_GROUPS)[number]['id']
const groupIds = HISTORY_GROUPS.map(g => g.id) as [GroupId, ...GroupId[]]

/** Entries per page on the screen (PAGE in ActivityTimeline.jsx). */
export const HISTORY_PAGE = 10

/** Query of GET /api/tasks/{taskId}/activity. */
export const historyQuery = z
  .object({
    kind: z.enum(groupIds, { message: `Use one of: ${groupIds.join(', ')}.` }).optional(),
    person: z.uuid({ message: 'Use the id of a person.' }).optional(),
    limit: z.coerce.number({ message: 'Use a number.' }).int({ message: 'Use a whole number.' }).min(1, { message: 'Ask for at least 1.' }).max(100, { message: 'Ask for at most 100.' }).default(HISTORY_PAGE),
    before: z.uuid({ message: 'Use the id of the last entry shown.' }).optional(),
  })
  .strict()
export type HistoryQuery = z.infer<typeof historyQuery>

type Person = { id: string; name: string }
export type HistoryEntry = {
  id: string
  // The logged action: status, refused, description, criteria, attachment, link, comment, …
  kind: string
  text: string
  // Null for a change no person made.
  by: Person | null
  at: string
  // Day and clock time in WIB, as the timeline shows them.
  date: string
  time: string
  before: unknown
  after: unknown
}

export type HistoryResult =
  | { kind: 'not_found' }
  | { kind: 'invalid'; errors: Record<string, string> }
  | {
      kind: 'ok'
      data: {
        task: { id: string; code: string }
        total: number
        groups: { id: GroupId; label: string; count: number }[]
        people: (Person & { count: number })[]
        days: { date: string; entries: HistoryEntry[] }[]
        // Id to pass as `before` for the next page; null on the last one.
        next: string | null
      }
    }

const wibDate = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' })
const wibTime = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Jakarta', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })

const actionsOf = (group: GroupId) => [...HISTORY_GROUPS.find(g => g.id === group)!.actions]

/** One page of an issue's history with the filter lists; not_found for an unknown task. */
export async function taskHistory(db: Db, taskId: string, query: HistoryQuery): Promise<HistoryResult> {
  const [task] = await db.select({ id: tasks.id, code: tasks.code }).from(tasks).where(eq(tasks.id, taskId))
  if (!task) return { kind: 'not_found' }

  const onTask = and(eq(activityLogs.entityType, 'task'), eq(activityLogs.entityId, taskId))!
  const byKind = query.kind ? inArray(activityLogs.action, actionsOf(query.kind)) : undefined
  const byPerson = query.person ? eq(activityLogs.actorId, query.person) : undefined

  let after: SQL | undefined
  if (query.before) {
    const [mark] = await db.select({ id: activityLogs.id }).from(activityLogs).where(and(onTask, eq(activityLogs.id, query.before)))
    if (!mark) return { kind: 'invalid', errors: { before: 'This entry is not in the issue’s history.' } }
    after = sql`(${activityLogs.createdAt}, ${activityLogs.id}) < (select created_at, id from activity_logs where id = ${query.before})`
  }

  const rows = await db
    .select({
      id: activityLogs.id,
      action: activityLogs.action,
      summary: activityLogs.summary,
      before: activityLogs.before,
      after: activityLogs.after,
      createdAt: activityLogs.createdAt,
      actorId: activityLogs.actorId,
      actorName: users.name,
    })
    .from(activityLogs)
    .leftJoin(users, eq(users.id, activityLogs.actorId))
    .where(and(onTask, byKind, byPerson, after))
    .orderBy(desc(activityLogs.createdAt), desc(activityLogs.id))
    .limit(query.limit + 1)
  const page = rows.slice(0, query.limit)

  // Counts for the two filter lists: per action and person, folded into groups and people.
  const tally = await db
    .select({ action: activityLogs.action, actorId: activityLogs.actorId, actorName: users.name, n: count() })
    .from(activityLogs)
    .leftJoin(users, eq(users.id, activityLogs.actorId))
    .where(onTask)
    .groupBy(activityLogs.action, activityLogs.actorId, users.name)
  const inGroup = (action: string, group: GroupId) => (actionsOf(group) as string[]).includes(action)
  const groups = HISTORY_GROUPS.filter(g => tally.some(t => inGroup(t.action, g.id))).map(g => ({
    id: g.id,
    label: g.label,
    count: tally.filter(t => inGroup(t.action, g.id) && (!query.person || t.actorId === query.person)).reduce((s, t) => s + t.n, 0),
  }))
  const names = new Map(tally.filter(t => t.actorId && t.actorName).map(t => [t.actorId!, t.actorName!]))
  const people = [...names]
    .map(([id, name]) => ({ id, name, count: tally.filter(t => t.actorId === id && (!query.kind || inGroup(t.action, query.kind))).reduce((s, t) => s + t.n, 0) }))
    .sort((a, b) => a.name.localeCompare(b.name))
  const total = tally.filter(t => (!query.kind || inGroup(t.action, query.kind)) && (!query.person || t.actorId === query.person)).reduce((s, t) => s + t.n, 0)

  const days: { date: string; entries: HistoryEntry[] }[] = []
  for (const r of page) {
    const date = wibDate.format(r.createdAt)
    if (days[days.length - 1]?.date !== date) days.push({ date, entries: [] })
    days[days.length - 1].entries.push({
      id: r.id,
      kind: r.action,
      text: r.summary,
      by: r.actorId ? { id: r.actorId, name: r.actorName ?? r.actorId } : null,
      at: r.createdAt.toISOString(),
      date,
      time: wibTime.format(r.createdAt),
      before: r.before,
      after: r.after,
    })
  }

  return { kind: 'ok', data: { task, total, groups, people, days, next: rows.length > query.limit ? page[page.length - 1].id : null } }
}
