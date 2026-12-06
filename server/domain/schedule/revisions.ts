import { and, desc, eq, inArray, isNull, or } from 'drizzle-orm'
import { alias } from 'drizzle-orm/pg-core'
import { z } from 'zod'
import type { Db } from '../../db/client'
import { ganttItems, holidays, projectMembers, projects, scheduleRevisions, users } from '../../db/schema'
import { jakartaToday } from '../portfolio/scope'
import { loadGanttTimeline } from './loadSchedule'
import { workCalendar } from './workCalendar'

// Baseline revisions of the Master Schedule (PRD rule 3, flow 4), the server side of
// requestRebaseline and decideRebaseline (src/store/actions.js). A request names the items whose
// dates move and why; it waits as Pending until a PM of the project approves or rejects it. Approving
// vN writes the new dates into the items, numbers every item's baseline N and refreshes the cached
// critical path. Until sign-in exists, the caller names the person asking or deciding.

type Tx = Parameters<Parameters<Db['transaction']>[0]>[0]

export const REASON_MIN = 15
const MAX_CHANGES = 500

const isoDate = z.iso.date({ message: 'Use a date like 2026-11-26.' })

/** Body of POST /api/projects/{id}/schedule/revisions. */
export const revisionRequestBody = z
  .object({
    requestedBy: z.uuid({ message: 'Use the id of the person asking.' }),
    reason: z.string().trim(),
    changes: z
      .array(z.object({ itemId: z.uuid({ message: 'Use schedule item ids.' }), to: z.object({ start: isoDate, end: isoDate }).strict() }).strict())
      .max(MAX_CHANGES, { message: `Move at most ${MAX_CHANGES} items in one request.` })
      .refine(changes => new Set(changes.map(c => c.itemId)).size === changes.length, { message: 'Each item once.' }),
  })
  .strict()
export type RevisionRequestBody = z.infer<typeof revisionRequestBody>

/** Body of PATCH /api/projects/{id}/schedule/revisions/{revisionId}. */
export const revisionDecisionBody = z
  .object({
    status: z.enum(['Approved', 'Rejected'], { message: 'Use Approved or Rejected.' }),
    decidedBy: z.uuid({ message: 'Use the id of the person deciding.' }),
    note: z.string().trim().optional(),
  })
  .strict()
export type RevisionDecisionBody = z.infer<typeof revisionDecisionBody>

type Person = { id: string; name: string }
type Dates = { start: string; end: string }
export type RevisionChange = { itemId: string; name: string; from: Dates; to: Dates }

export type Revision = {
  id: string
  version: number
  status: 'Pending' | 'Approved' | 'Rejected'
  reason: string
  changes: RevisionChange[]
  requestedBy: Person
  requestedAt: string
  decidedBy: Person | null
  decidedAt: string | null
  decisionNote: string | null
}

export type FieldErrors = Record<string, string>
type Conflict = { kind: 'conflict'; code: string; message: string }
export type RequestResult = { kind: 'not_found' } | { kind: 'invalid'; errors: FieldErrors } | Conflict | { kind: 'ok'; data: Revision }
export type DecideResult =
  | { kind: 'not_found' }
  | { kind: 'invalid'; errors: FieldErrors }
  | Conflict
  | { kind: 'ok'; data: { revision: Revision; baseline: { version: number; moved: number; critical: number } | null } }

const decider = alias(users, 'decider')

async function selectRevisions(db: Db | Tx, projectId: string, revisionId?: string): Promise<Revision[]> {
  const rows = await db
    .select({
      revision: scheduleRevisions,
      requestedBy: { id: users.id, name: users.name },
      decidedBy: { id: decider.id, name: decider.name },
    })
    .from(scheduleRevisions)
    .innerJoin(users, eq(users.id, scheduleRevisions.requestedBy))
    .leftJoin(decider, eq(decider.id, scheduleRevisions.decidedBy))
    .where(and(eq(scheduleRevisions.projectId, projectId), revisionId ? eq(scheduleRevisions.id, revisionId) : undefined))
    .orderBy(desc(scheduleRevisions.version))
  return rows.map(({ revision: r, requestedBy, decidedBy }) => ({
    id: r.id,
    version: r.version,
    status: r.status,
    reason: r.reason,
    changes: r.changes as RevisionChange[],
    requestedBy,
    requestedAt: r.requestedAt.toISOString(),
    decidedBy: decidedBy?.id ? decidedBy : null,
    decidedAt: r.decidedAt?.toISOString() ?? null,
    decisionNote: r.decisionNote,
  }))
}

/** The project's revisions, newest first, or null when the project does not exist. */
export async function listRevisions(db: Db, projectId: string): Promise<{ data: Revision[] } | null> {
  const [project] = await db.select({ id: projects.id }).from(projects).where(eq(projects.id, projectId))
  if (!project) return null
  return { data: await selectRevisions(db, projectId) }
}

/**
 * How a person stands on a project: null when there is no active person with this id. A PM of the
 * project is its PIC, a member in the pm role, or an admin; anyone on the project may ask.
 */
async function standing(tx: Tx, project: { id: string; picId: string }, userId: string) {
  const [person] = await tx
    .select({ name: users.name, globalRole: users.globalRole, projectRole: projectMembers.projectRole })
    .from(users)
    .leftJoin(projectMembers, and(eq(projectMembers.userId, users.id), eq(projectMembers.projectId, project.id)))
    .where(and(eq(users.id, userId), eq(users.isActive, true)))
  if (!person) return null
  const admin = person.globalRole === 'admin'
  const pm = admin || project.picId === userId || person.projectRole === 'pm'
  return { pm, onProject: pm || (person.projectRole !== null && person.projectRole !== 'viewer') }
}

const lockProject = (tx: Tx, projectId: string) =>
  tx.select({ id: projects.id, picId: projects.picId }).from(projects).where(eq(projects.id, projectId)).for('update')

const pendingConflict = (version: number): Conflict => ({
  kind: 'conflict',
  code: 'revision_pending',
  message: `Baseline v${version} is already waiting for approval. Decide on it first.`,
})

const isUniqueViolation = (error: unknown) => {
  const e = error as { code?: string; cause?: { code?: string } }
  return (e.cause ?? e).code === '23505'
}

/**
 * Asks for a new baseline. The server fills each change's item name and the baseline dates it
 * moves from. Only one request per project waits at a time; the version is the highest so far + 1.
 * The first baseline (v1) may move nothing: approving it fixes the planned dates as the baseline.
 */
export async function requestRevision(db: Db, projectId: string, body: RevisionRequestBody): Promise<RequestResult> {
  try {
    return await db.transaction(async (tx): Promise<RequestResult> => {
      // The project row lock keeps two requests from taking the same version.
      const [project] = await lockProject(tx, projectId)
      if (!project) return { kind: 'not_found' }

      const existing = await tx
        .select({ version: scheduleRevisions.version, status: scheduleRevisions.status })
        .from(scheduleRevisions)
        .where(eq(scheduleRevisions.projectId, projectId))
      const pending = existing.find(r => r.status === 'Pending')
      if (pending) return pendingConflict(pending.version)
      const version = Math.max(0, ...existing.map(r => r.version)) + 1

      const errors: FieldErrors = {}
      const person = await standing(tx, project, body.requestedBy)
      if (!person) errors.requestedBy = 'No active person with this id.'
      else if (!person.onProject) errors.requestedBy = 'Only people on this project can ask for a baseline change.'
      if (body.reason.length < REASON_MIN) errors.reason = `Write at least ${REASON_MIN} characters, so the approver knows why the dates move.`
      if (!body.changes.length && existing.some(r => r.status === 'Approved')) errors.changes = 'Pick at least one item to move.'

      const ids = body.changes.map(c => c.itemId)
      const items = ids.length
        ? await tx
            .select({ id: ganttItems.id, name: ganttItems.name, isMilestone: ganttItems.isMilestone, start: ganttItems.baselineStart, end: ganttItems.baselineEnd })
            .from(ganttItems)
            .where(and(eq(ganttItems.projectId, projectId), inArray(ganttItems.id, ids)))
        : []
      const byId = new Map(items.map(i => [i.id, i]))
      const changes: RevisionChange[] = []
      body.changes.forEach(({ itemId, to }, index) => {
        const item = byId.get(itemId)
        const key = `changes.${index}`
        if (!item) errors[`${key}.itemId`] = 'This item is not in the project’s schedule.'
        else if (to.end < to.start) errors[`${key}.to`] = 'The end is before the start.'
        else if (item.isMilestone && to.start !== to.end) errors[`${key}.to`] = 'A milestone is a single day: use the same start and end.'
        else if (to.start === item.start && to.end === item.end) errors[`${key}.to`] = 'The item already has these baseline dates.'
        else changes.push({ itemId, name: item.name, from: { start: item.start, end: item.end }, to })
      })
      if (Object.keys(errors).length) return { kind: 'invalid', errors }

      const [created] = await tx
        .insert(scheduleRevisions)
        .values({ projectId, version, reason: body.reason, changes, requestedBy: body.requestedBy })
        .returning({ id: scheduleRevisions.id })
      const [revision] = await selectRevisions(tx, projectId, created.id)
      return { kind: 'ok', data: revision }
    })
  } catch (error) {
    // Another request won the race for the pending slot.
    if (isUniqueViolation(error)) return { kind: 'conflict', code: 'revision_pending', message: 'Another baseline change request was just sent. Decide on it first.' }
    throw error
  }
}

/**
 * Approves or rejects a pending revision. Only a PM of the project decides; a rejection needs a
 * note for the requester. Approving vN moves each changed item to its new baseline dates (its
 * work-day duration stays, for forecasts), sets every item's baseline_version to N and refreshes
 * is_critical_path on `today`. Refused as stale when an item changed or left since the request.
 */
export async function decideRevision(
  db: Db,
  projectId: string,
  revisionId: string,
  body: RevisionDecisionBody,
  { today = jakartaToday() } = {},
): Promise<DecideResult> {
  return db.transaction(async (tx): Promise<DecideResult> => {
    const [project] = await lockProject(tx, projectId)
    if (!project) return { kind: 'not_found' }
    const [revision] = await tx
      .select()
      .from(scheduleRevisions)
      .where(and(eq(scheduleRevisions.id, revisionId), eq(scheduleRevisions.projectId, projectId)))
      .for('update')
    if (!revision) return { kind: 'not_found' }
    if (revision.status !== 'Pending') {
      return { kind: 'conflict', code: 'revision_decided', message: `Baseline v${revision.version} was already ${revision.status.toLowerCase()}.` }
    }

    const errors: FieldErrors = {}
    const person = await standing(tx, project, body.decidedBy)
    if (!person) errors.decidedBy = 'No active person with this id.'
    else if (!person.pm) errors.decidedBy = 'Only a PM of this project can approve or reject a baseline change.'
    if (body.status === 'Rejected' && !body.note) errors.note = 'Write why the change is rejected; the requester sees it.'
    if (Object.keys(errors).length) return { kind: 'invalid', errors }

    const changes = revision.changes as RevisionChange[]
    const items = body.status === 'Approved' ? await tx.select().from(ganttItems).where(eq(ganttItems.projectId, projectId)) : []
    const byId = new Map(items.map(i => [i.id, i]))
    const stale = changes.some(c => {
      const item = byId.get(c.itemId)
      return !item || item.baselineStart !== c.from.start || item.baselineEnd !== c.from.end
    })
    if (body.status === 'Approved' && stale) {
      return {
        kind: 'conflict',
        code: 'revision_stale',
        message: 'Some items of this request changed or left the schedule since it was sent. Reject it and ask again.',
      }
    }

    const now = new Date()
    await tx
      .update(scheduleRevisions)
      .set({ status: body.status, decidedBy: body.decidedBy, decidedAt: now, decisionNote: body.note || null, updatedAt: now })
      .where(eq(scheduleRevisions.id, revisionId))

    let baseline: { version: number; moved: number; critical: number } | null = null
    if (body.status === 'Approved') {
      const daysOff = await tx
        .select({ date: holidays.holidayDate })
        .from(holidays)
        .where(or(isNull(holidays.projectId), eq(holidays.projectId, projectId)))
      const cal = workCalendar(daysOff.map(h => h.date))
      for (const change of changes) {
        const item = byId.get(change.itemId)!
        // The work itself does not grow with the new dates: keep its duration for forecasts.
        const durationDays = item.durationDays ?? (item.isMilestone ? 0 : cal.workDays(item.baselineStart, item.baselineEnd))
        await tx
          .update(ganttItems)
          .set({ baselineStart: change.to.start, baselineEnd: change.to.end, durationDays, updatedAt: now })
          .where(eq(ganttItems.id, item.id))
      }

      // The critical path follows the new baseline; the cache serves list queries.
      const timeline = await loadGanttTimeline(tx, projectId, { asOf: today }, { today })
      const critical = timeline!.data.phases.flatMap(p => p.items).filter(r => r.critical).map(r => r.id)
      await tx.update(ganttItems).set({ baselineVersion: revision.version, isCriticalPath: false, updatedAt: now }).where(eq(ganttItems.projectId, projectId))
      if (critical.length) await tx.update(ganttItems).set({ isCriticalPath: true }).where(and(eq(ganttItems.projectId, projectId), inArray(ganttItems.id, critical)))
      baseline = { version: revision.version, moved: changes.length, critical: critical.length }
    }

    const [decided] = await selectRevisions(tx, projectId, revisionId)
    return { kind: 'ok', data: { revision: decided, baseline } }
  })
}
