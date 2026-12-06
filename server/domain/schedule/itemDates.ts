import { eq } from 'drizzle-orm'
import { z } from 'zod'
import type { Db } from '../../db/client'
import { ganttItems } from '../../db/schema'
import { jakartaToday } from '../portfolio/scope'
import { loadGanttTimeline, refreshCriticalPath } from './loadSchedule'
import { isoDate, lockProject, pendingConflict, requestRevision, standing, type Conflict, type FieldErrors, type Revision, type RevisionChange } from './revisions'

// New dates for one Gantt bar, dragged or resized (PRD flow 4), guarded by the baseline (rule 3).
// While the schedule has no approved baseline it is a draft: a PM changes the dates directly.
// Once a baseline is approved, the dates are only a proposal: without a reason the answer says a
// revision is needed and what it would move; with a reason it becomes a baseline change request.
// What can move follows the screen (dragModes in src/pages/master-schedule/useBarDrag.js): a finished
// item is history, a started item keeps its actual start, a milestone stays one day.

/** Body of PATCH /api/projects/{id}/schedule/items/{itemId}. */
export const itemDatesBody = z
  .object({
    changedBy: z.uuid({ message: 'Use the id of the person changing the schedule.' }),
    start: isoDate,
    end: isoDate,
    // Why the dates move; sends the change for approval once a baseline is approved.
    reason: z.string().trim().optional(),
  })
  .strict()
export type ItemDatesBody = z.infer<typeof itemDatesBody>

type ItemBaseline = { id: string; name: string; baseline: { start: string; end: string; version: number | null } }

export type ItemDatesResult =
  | { kind: 'not_found' }
  | { kind: 'invalid'; errors: FieldErrors }
  | Conflict
  | { kind: 'revision_required'; baseline: number; change: RevisionChange }
  | { kind: 'unchanged'; item: ItemBaseline }
  | { kind: 'applied'; item: ItemBaseline; critical: number }
  | { kind: 'requested'; revision: Revision }

// Field keys of a single-item request, as this endpoint's body names them.
const fieldOf = (key: string) => (key === 'requestedBy' ? 'changedBy' : key.startsWith('changes.') ? 'end' : key)

export async function changeItemDates(
  db: Db,
  projectId: string,
  itemId: string,
  body: ItemDatesBody,
  { today = jakartaToday() } = {},
): Promise<ItemDatesResult> {
  const timeline = await loadGanttTimeline(db, projectId, { asOf: today }, { today })
  const row = timeline?.data.phases.flatMap(p => p.items).find(r => r.id === itemId)
  if (!timeline || !row) return { kind: 'not_found' }
  const { pending, baseline } = timeline.data
  if (pending) return pendingConflict(pending.version)
  if (row.state === 'done') return { kind: 'conflict', code: 'item_finished', message: `${row.name} is finished; its dates are history and do not move.` }

  const errors: FieldErrors = {}
  if (body.end < body.start) errors.end = 'The end is before the start.'
  else if (row.isMilestone && body.start !== body.end) errors.end = 'A milestone is a single day: use the same start and end.'
  else if (!row.isMilestone && row.actual.start && body.start !== row.actual.start) {
    errors.start = `${row.name} started on ${row.actual.start}; only its finish can change.`
  }
  if (Object.keys(errors).length) return { kind: 'invalid', errors }

  const item = (start: string, end: string): ItemBaseline => ({ id: row.id, name: row.name, baseline: { start, end, version: row.baseline.version } })
  if (body.start === row.baseline.start && body.end === row.baseline.end) return { kind: 'unchanged', item: item(body.start, body.end) }

  if (baseline) {
    const change = { itemId, name: row.name, from: { start: row.baseline.start, end: row.baseline.end }, to: { start: body.start, end: body.end } }
    if (!body.reason) return { kind: 'revision_required', baseline: baseline.version, change }
    const sent = await requestRevision(db, projectId, { requestedBy: body.changedBy, reason: body.reason, changes: [{ itemId, to: change.to }] })
    if (sent.kind === 'invalid') return { kind: 'invalid', errors: Object.fromEntries(Object.entries(sent.errors).map(([k, v]) => [fieldOf(k), v])) }
    if (sent.kind === 'ok') return { kind: 'requested', revision: sent.data }
    return sent
  }

  // A draft schedule: a PM of the project sets the dates directly.
  return db.transaction(async (tx): Promise<ItemDatesResult> => {
    const [project] = await lockProject(tx, projectId)
    if (!project) return { kind: 'not_found' }
    const person = await standing(tx, project, body.changedBy)
    if (!person) return { kind: 'invalid', errors: { changedBy: 'No active person with this id.' } }
    if (!person.pm) return { kind: 'invalid', errors: { changedBy: 'Only a PM of this project can plan its schedule.' } }
    await tx.update(ganttItems).set({ baselineStart: body.start, baselineEnd: body.end, updatedAt: new Date() }).where(eq(ganttItems.id, itemId))
    const critical = await refreshCriticalPath(tx, projectId, today)
    return { kind: 'applied', item: item(body.start, body.end), critical }
  })
}
