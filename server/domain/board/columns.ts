import { asc, count, eq } from 'drizzle-orm'
import { z } from 'zod'
import type { Db, Tx } from '../../db/client'
import { COLUMN_LABEL_MAX, kanbanColumns, projects, taskStatus, tasks, WIP_MAX } from '../../db/schema'
import { managesProject, NO_PERSON, seesProject, standing } from '../access/policy'
import { logActivity } from '../activity/log'
import { STATUS_LABELS } from '../tasks/status'

// The columns of a project's Kanban board (src/data/kanban.js, src/pages/task-board/ColumnSettings.jsx).
// Each column shows one task status; a PM of the project renames, reorders and hides columns and sets
// WIP limits, and saves the whole setup at once, as the panel does. A project with nothing saved
// shows the default board: every status in workflow order, named after it, no limits.

type Status = (typeof taskStatus.enumValues)[number]
const STATUSES = taskStatus.enumValues

export type Column = { status: Status; label: string; wip: number | null; hidden: boolean }
export type WipState = 'none' | 'under' | 'at' | 'over'

/** Where a column stands against its WIP limit (wipState in src/data/kanban.js). */
export function wipState(cards: number, wip: number | null): WipState {
  if (wip == null) return 'none'
  return cards > wip ? 'over' : cards === wip ? 'at' : 'under'
}

/** The saved columns in order, with any status they miss added at the end (boardColumns in kanban.js). */
export function withDefaults(saved: Column[]): Column[] {
  const known = saved.filter(c => STATUSES.includes(c.status))
  const missing = STATUSES.filter(s => !known.some(c => c.status === s)).map(status => ({ status, label: STATUS_LABELS[status], wip: null, hidden: false }))
  return [...known, ...missing]
}

/** Body of PUT /api/projects/{id}/board/columns: every column, in board order. */
export const columnsBody = z
  .object({
    changedBy: z.uuid({ message: 'Use the id of the person changing the board.' }),
    columns: z
      .array(
        z
          .object({
            status: z.enum(STATUSES, { message: `Use one of: ${STATUSES.join(', ')}.` }),
            label: z.string({ message: 'Give the column a name.' }),
            wip: z.number({ message: `A whole number from 1 to ${WIP_MAX}, or null for no limit.` }).nullable(),
            hidden: z.boolean({ message: 'Use true or false.' }),
          })
          .strict(),
      )
      .max(STATUSES.length * 2, { message: 'Send each status once.' }),
  })
  .strict()
export type ColumnsBody = z.infer<typeof columnsBody>

/**
 * Problems with a column setup, by field (columnErrors in kanban.js): `columns.{i}.label`,
 * `columns.{i}.wip`, and `columns` for the set as a whole. Empty when it can be saved.
 */
export function columnErrors(columns: Column[]): Record<string, string> {
  const errors: Record<string, string> = {}
  const statuses = columns.map(c => c.status)
  if (statuses.length !== STATUSES.length || STATUSES.some(s => !statuses.includes(s))) {
    errors.columns = `List every status once: ${STATUSES.join(', ')}.`
  } else if (columns.every(c => c.hidden)) {
    errors.columns = 'Keep at least one column on the board.'
  }
  const seen = new Map<string, string>()
  columns.forEach((c, i) => {
    const label = c.label.trim()
    if (!label) errors[`columns.${i}.label`] = 'Give the column a name.'
    else if (label.length > COLUMN_LABEL_MAX) errors[`columns.${i}.label`] = `Keep it to ${COLUMN_LABEL_MAX} characters.`
    else if (seen.has(label.toLowerCase())) errors[`columns.${i}.label`] = `“${seen.get(label.toLowerCase())}” already has this name.`
    else seen.set(label.toLowerCase(), label)
    if (c.wip !== null && !(Number.isInteger(c.wip) && c.wip >= 1 && c.wip <= WIP_MAX)) {
      errors[`columns.${i}.wip`] = `A whole number from 1 to ${WIP_MAX}, or null for no limit.`
    }
  })
  return errors
}

/** What changed between two setups, in the activity log's words; empty when nothing did. */
export function boardChanges(before: Column[], after: Column[]): string[] {
  const was = new Map(before.map(c => [c.status, c]))
  const changes: string[] = []
  const limit = (wip: number | null) => (wip == null ? 'none' : String(wip))
  for (const c of after) {
    const old = was.get(c.status)!
    if (old.label !== c.label) changes.push(`${old.label} renamed to ${c.label}`)
    if (old.hidden !== c.hidden) changes.push(`${c.label} ${c.hidden ? 'hidden' : 'shown'}`)
    if (old.wip !== c.wip) changes.push(`${c.label} WIP limit ${limit(old.wip)} → ${limit(c.wip)}`)
  }
  if (before.map(c => c.status).join() !== after.map(c => c.status).join()) changes.push(`Order: ${after.map(c => c.label).join(', ')}`)
  return changes
}

async function savedColumns(db: Db | Tx, projectId: string): Promise<Column[]> {
  const rows = await db
    .select({ status: kanbanColumns.status, label: kanbanColumns.label, wip: kanbanColumns.wipLimit, hidden: kanbanColumns.isHidden })
    .from(kanbanColumns)
    .where(eq(kanbanColumns.projectId, projectId))
    .orderBy(asc(kanbanColumns.orderIndex), asc(kanbanColumns.status))
  return rows
}

/** The board as the screen shows it: each column with its status, cards now and WIP state. */
export async function boardOf(db: Db | Tx, project: { id: string; code: string }) {
  const saved = await savedColumns(db, project.id)
  const cards = await db.select({ status: tasks.status, n: count() }).from(tasks).where(eq(tasks.projectId, project.id)).groupBy(tasks.status)
  const countOf = (s: Status) => cards.find(c => c.status === s)?.n ?? 0
  return {
    project,
    saved: saved.length > 0,
    columns: withDefaults(saved).map(c => ({ ...c, statusLabel: STATUS_LABELS[c.status], cards: countOf(c.status), wipState: wipState(countOf(c.status), c.wip) })),
  }
}

export type Board = Awaited<ReturnType<typeof boardOf>>

type Refusal = { kind: 'refused'; message: string }

/** The project's board for a person who may see it. */
export async function loadBoard(db: Db, projectId: string, viewerId: string): Promise<{ kind: 'not_found' } | Refusal | { kind: 'ok'; data: Board }> {
  const [project] = await db.select({ id: projects.id, code: projects.code }).from(projects).where(eq(projects.id, projectId))
  if (!project) return { kind: 'not_found' }
  const person = await standing(db, projectId, viewerId)
  if (!person) return { kind: 'refused', message: NO_PERSON }
  if (!seesProject(person)) return { kind: 'refused', message: `Only people on the project see the ${project.code} board.` }
  return { kind: 'ok', data: await boardOf(db, project) }
}

export type SaveResult =
  | { kind: 'not_found' }
  | { kind: 'invalid'; errors: Record<string, string> }
  | { kind: 'ok'; data: Board & { result: 'saved' | 'unchanged'; changes: string[] } }

/** Saves the whole column setup, in order; only a PM of the project. Logged on the board's history. */
export async function saveColumns(db: Db, projectId: string, body: ColumnsBody): Promise<SaveResult> {
  return db.transaction(async (tx): Promise<SaveResult> => {
    // The project row is locked, so two PMs saving at once save one after the other.
    const [project] = await tx.select({ id: projects.id, code: projects.code }).from(projects).where(eq(projects.id, projectId)).for('update')
    if (!project) return { kind: 'not_found' }
    const person = await standing(tx, projectId, body.changedBy)
    const errors: Record<string, string> = {}
    if (!person) errors.changedBy = NO_PERSON
    else if (!managesProject(person)) errors.changedBy = `Only a PM of ${project.code} can change its board.`
    Object.assign(errors, columnErrors(body.columns))
    if (Object.keys(errors).length) return { kind: 'invalid', errors }

    const next = body.columns.map(c => ({ ...c, label: c.label.trim() }))
    const before = withDefaults(await savedColumns(tx, projectId))
    const changes = boardChanges(before, next)
    if (changes.length) {
      await tx.delete(kanbanColumns).where(eq(kanbanColumns.projectId, projectId))
      await tx.insert(kanbanColumns).values(next.map((c, orderIndex) => ({ projectId, status: c.status, label: c.label, orderIndex, wipLimit: c.wip, isHidden: c.hidden })))
      await logActivity(tx, [
        { projectId, entityType: 'board', entityId: projectId, action: 'board', summary: `Board columns: ${changes.join('; ')}`, actorId: body.changedBy, before: { columns: before }, after: { columns: next } },
      ])
    }
    return { kind: 'ok', data: { ...(await boardOf(tx, project)), result: changes.length ? 'saved' : 'unchanged', changes } }
  })
}
