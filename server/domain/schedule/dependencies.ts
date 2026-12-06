import { eq } from 'drizzle-orm'
import { z } from 'zod'
import type { Db } from '../../db/client'
import { ganttItems } from '../../db/schema'
import { jakartaToday } from '../portfolio/scope'
import { loadGanttTimeline, projectCalendar, refreshCriticalPath, type GanttRow } from './loadSchedule'
import { lockProject, standing, type Conflict, type FieldErrors } from './revisions'
import type { DependencyType } from './scheduleMath'
import type { WorkCalendar } from './workCalendar'

// Dependencies of the Master Schedule: which item an item follows, and how (FS, SS, FF). Links are
// logic, not dates, so a PM changes them without a baseline revision; the critical path is worked out
// again. When the new link is broken on the current dates, the answer proposes the dates the item
// would need: the PM sends those through the item dates endpoint, which applies them to a draft or
// asks for a baseline change (PRD flow 4). A link never closes a loop: the critical path could not
// be worked out on one.

/** Body of PUT /api/projects/{id}/schedule/items/{itemId}/dependency. dependsOn null: follows nothing. */
export const dependencyBody = z
  .object({
    changedBy: z.uuid({ message: 'Use the id of the person changing the schedule.' }),
    dependsOn: z.uuid({ message: 'Use a schedule item id, or null.' }).nullable(),
    type: z.enum(['FS', 'SS', 'FF'], { message: 'Use FS, SS or FF.' }).optional(),
  })
  .strict()
  .refine(b => b.dependsOn !== null || b.type === undefined, { message: 'Leave out type when the item follows nothing.', path: ['type'] })
export type DependencyBody = z.infer<typeof dependencyBody>

type Linkable = { id: string; name: string; dependsOn: string | null }

/**
 * The loop `itemId` following `predecessorId` would close, as names from the item back to itself
 * ([item, predecessor, …, item]), or null when there is none.
 */
export function findLoop(items: Linkable[], itemId: string, predecessorId: string): string[] | null {
  const byId = new Map(items.map(i => [i.id, i]))
  const path = [byId.get(itemId)?.name ?? itemId]
  const seen = new Set<string>()
  for (let at: string | null = predecessorId; at && !seen.has(at); at = byId.get(at)?.dependsOn ?? null) {
    seen.add(at)
    path.push(byId.get(at)?.name ?? at)
    if (at === itemId) return path
  }
  return null
}

type Dates = { start: string; end: string }

/**
 * Dates on which `row` keeps the link to `from`, keeping its length in work days, or null when it
 * cannot take them: a finished item, or a started one whose start would have to move (only its
 * finish changes). FS: the next work day after the predecessor finishes (a milestone: that day).
 * SS: the predecessor's start. FF: finishing with the predecessor.
 */
export function datesKeepingLink(row: GanttRow, from: GanttRow, type: DependencyType, cal: WorkCalendar): Dates | null {
  if (row.state === 'done') return null
  const length = row.isMilestone ? 0 : cal.workDaysDiff(row.current.start, row.current.end)
  let start: string
  if (type === 'FF') start = cal.shiftWorkDays(cal.addWorkDays(from.current.end, 0), -length)
  else if (type === 'SS') start = cal.addWorkDays(from.current.start, 0)
  else start = row.isMilestone ? from.current.end : cal.addWorkDays(from.current.end, 1)
  if (row.actual.start) {
    // Started: only the finish moves, out to the predecessor's.
    if (type !== 'FF' || row.isMilestone) return null
    return { start: row.actual.start, end: from.current.end }
  }
  return { start, end: cal.shiftWorkDays(start, length) }
}

export type DependencyResult =
  | { kind: 'not_found' }
  | { kind: 'invalid'; errors: FieldErrors }
  | Conflict
  | {
      kind: 'ok'
      data: {
        result: 'applied' | 'unchanged'
        item: { id: string; name: string; dependsOn: { id: string; name: string; type: DependencyType } | null }
        // The link is broken on the current dates, and the dates that would keep it.
        conflict: boolean
        proposal: Dates | null
        // The approved baseline a proposal would go through, null for a draft schedule.
        baseline: number | null
        critical: number
      }
    }

/**
 * Sets or clears the predecessor of one item. Only a PM of the project; not on a finished item
 * (history), not on itself, another project's item or a loop.
 */
export async function setDependency(db: Db, projectId: string, itemId: string, body: DependencyBody, { today = jakartaToday() } = {}): Promise<DependencyResult> {
  return db.transaction(async (tx): Promise<DependencyResult> => {
    const [project] = await lockProject(tx, projectId)
    if (!project) return { kind: 'not_found' }
    const before = await loadGanttTimeline(tx, projectId, { asOf: today }, { today })
    const rows = before!.data.phases.flatMap(p => p.items)
    const row = rows.find(r => r.id === itemId)
    if (!row) return { kind: 'not_found' }

    const errors: FieldErrors = {}
    const person = await standing(tx, project, body.changedBy)
    if (!person) errors.changedBy = 'No active person with this id.'
    else if (!person.pm) errors.changedBy = 'Only a PM of this project can plan its schedule.'
    const { dependsOn } = body
    if (dependsOn === itemId) errors.dependsOn = 'An item cannot follow itself.'
    else if (dependsOn && !rows.some(r => r.id === dependsOn)) errors.dependsOn = 'This item is not in the project’s schedule.'
    else if (dependsOn) {
      const loop = findLoop(rows.map(r => ({ id: r.id, name: r.name, dependsOn: r.dependsOn?.id ?? null })), itemId, dependsOn)
      if (loop) errors.dependsOn = `This link would make a loop: ${loop.join(' → ')}.`
    }
    if (Object.keys(errors).length) return { kind: 'invalid', errors }
    if (row.state === 'done') return { kind: 'conflict', code: 'item_finished', message: `${row.name} is finished; its link is history.` }

    const type = dependsOn ? (body.type ?? 'FS') : null
    const unchanged = (row.dependsOn?.id ?? null) === dependsOn && (row.dependsOn?.type ?? null) === type
    if (!unchanged) {
      await tx.update(ganttItems).set({ dependsOnId: dependsOn, dependencyType: type, updatedAt: new Date() }).where(eq(ganttItems.id, itemId))
    }
    const critical = await refreshCriticalPath(tx, projectId, today)

    const after = (await loadGanttTimeline(tx, projectId, { asOf: today }, { today }))!.data
    const byId = new Map(after.phases.flatMap(p => p.items).map(r => [r.id, r]))
    const now = byId.get(itemId)!
    const from = dependsOn ? byId.get(dependsOn)! : null
    const cal = await projectCalendar(tx, projectId)
    return {
      kind: 'ok',
      data: {
        result: unchanged ? 'unchanged' : 'applied',
        item: { id: now.id, name: now.name, dependsOn: from && type ? { id: from.id, name: from.name, type } : null },
        conflict: now.conflict,
        proposal: now.conflict && from && type ? datesKeepingLink(now, from, type, cal) : null,
        baseline: after.baseline?.version ?? null,
        critical,
      },
    }
  })
}
