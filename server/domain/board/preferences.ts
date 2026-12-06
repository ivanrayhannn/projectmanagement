import { and, eq } from 'drizzle-orm'
import { z } from 'zod'
import type { Db } from '../../db/client'
import { boardPreferences, boardSwimlane, projects } from '../../db/schema'
import { NO_PERSON, seesProject, standing } from '../access/policy'

// Each person's way of looking at a project's board (TaskBoard.jsx: the Swimlanes select and the lane
// toggles): the swimlanes it is split into and the lanes they folded. It is a view of their own, so
// anyone who may see the board saves it for themselves, and it is not part of the audit trail.
// GET /api/projects/{id}/board opens with it when the request names no swimlanes.

const SWIMLANES = boardSwimlane.enumValues
export type Swimlane = (typeof SWIMLANES)[number]
export const LANES_FOLDED_MAX = 100

/** Lane id of the lanes with no person or module (Unassigned, No module), as stored and sent. */
export const NO_LANE = 'none'

/** Body of PUT /api/projects/{id}/board/preferences. */
export const preferenceBody = z
  .object({
    changedBy: z.uuid({ message: 'Use the id of the person whose board this is.' }),
    swimlane: z.enum(SWIMLANES, { message: `Use one of: ${SWIMLANES.join(', ')}.` }),
    // Lanes folded under this grouping; leave out to fold none.
    collapsed: z
      .array(z.string().trim().min(1, { message: 'Use a lane id.' }).max(64, { message: 'Use a lane id.' }))
      .max(LANES_FOLDED_MAX, { message: `Fold at most ${LANES_FOLDED_MAX} lanes.` })
      .default([]),
  })
  .strict()
  .refine(b => b.swimlane !== 'none' || b.collapsed.length === 0, { message: 'Fold lanes only when the board has swimlanes.', path: ['collapsed'] })
export type PreferenceBody = z.infer<typeof preferenceBody>

export type Preference = { swimlane: Swimlane; collapsed: string[]; saved: boolean }

/** A person's preference for the board, or the default (no swimlanes, nothing folded). */
export async function preferenceOf(db: Db, projectId: string, userId: string): Promise<Preference> {
  const [row] = await db
    .select({ swimlane: boardPreferences.swimlane, collapsed: boardPreferences.collapsedLanes })
    .from(boardPreferences)
    .where(and(eq(boardPreferences.userId, userId), eq(boardPreferences.projectId, projectId)))
  return row ? { ...row, saved: true } : { swimlane: 'none', collapsed: [], saved: false }
}

type Access = { kind: 'not_found' } | { kind: 'refused'; message: string } | { kind: 'ok' }

async function boardAccess(db: Db, projectId: string, userId: string): Promise<Access> {
  const [project] = await db.select({ code: projects.code }).from(projects).where(eq(projects.id, projectId))
  if (!project) return { kind: 'not_found' }
  const person = await standing(db, projectId, userId)
  if (!person) return { kind: 'refused', message: NO_PERSON }
  return seesProject(person) ? { kind: 'ok' } : { kind: 'refused', message: `Only people on the project see the ${project.code} board.` }
}

export async function loadPreference(db: Db, projectId: string, viewerId: string): Promise<Exclude<Access, { kind: 'ok' }> | { kind: 'ok'; data: Preference }> {
  const access = await boardAccess(db, projectId, viewerId)
  return access.kind === 'ok' ? { kind: 'ok', data: await preferenceOf(db, projectId, viewerId) } : access
}

/** Saves the person's own preference; a person who may not see the board is refused on changedBy. */
export async function savePreference(db: Db, projectId: string, body: PreferenceBody): Promise<{ kind: 'not_found' } | { kind: 'invalid'; errors: Record<string, string> } | { kind: 'ok'; data: Preference }> {
  const access = await boardAccess(db, projectId, body.changedBy)
  if (access.kind === 'not_found') return access
  if (access.kind === 'refused') return { kind: 'invalid', errors: { changedBy: access.message } }
  const collapsed = [...new Set(body.collapsed)]
  await db
    .insert(boardPreferences)
    .values({ userId: body.changedBy, projectId, swimlane: body.swimlane, collapsedLanes: collapsed })
    .onConflictDoUpdate({ target: [boardPreferences.userId, boardPreferences.projectId], set: { swimlane: body.swimlane, collapsedLanes: collapsed, updatedAt: new Date() } })
  return { kind: 'ok', data: { swimlane: body.swimlane, collapsed, saved: true } }
}
