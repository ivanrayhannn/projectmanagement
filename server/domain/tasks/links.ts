import { and, asc, eq, inArray, or } from 'drizzle-orm'
import { alias } from 'drizzle-orm/pg-core'
import { z } from 'zod'
import type { Db, Tx } from '../../db/client'
import { projectMembers, taskLinks, tasks, users } from '../../db/schema'
import { logActivity, type ActivityEntry } from '../activity/log'
import { taskForEdit } from './access'

// Links between issues (src/store/actions.js linkIssues / unlinkIssues). A link is one row per pair
// in the direction it reads (source blocks / relates to / duplicates target); each issue shows it
// from its own side, the target with the inverse kind. A pair is linked once, never an issue to
// itself; issues of other projects may be linked. Both issues' activity logs record it, in the
// timeline's words.

export const LINK_KINDS = {
  blocks: 'Blocks',
  blockedBy: 'Is blocked by',
  relates: 'Relates to',
  duplicates: 'Duplicates',
  duplicatedBy: 'Is duplicated by',
} as const
export type LinkKind = keyof typeof LINK_KINDS
const INVERSE: Record<LinkKind, LinkKind> = { blocks: 'blockedBy', blockedBy: 'blocks', relates: 'relates', duplicates: 'duplicatedBy', duplicatedBy: 'duplicates' }

// How a kind seen from an issue is stored: the stored type, and whether the issue is the source.
const STORED: Record<LinkKind, { type: 'blocks' | 'relates' | 'duplicates'; fromIsSource: boolean }> = {
  blocks: { type: 'blocks', fromIsSource: true },
  blockedBy: { type: 'blocks', fromIsSource: false },
  relates: { type: 'relates', fromIsSource: true },
  duplicates: { type: 'duplicates', fromIsSource: true },
  duplicatedBy: { type: 'duplicates', fromIsSource: false },
}

const CODE = /^[A-Z][A-Z0-9]{1,9}-[0-9]{1,10}$/

/** Body of POST /api/tasks/{taskId}/links: the kind as this issue reads it, and the other issue (id or code). */
export const linkBody = z
  .object({
    changedBy: z.uuid({ message: 'Use the id of the person changing the issue.' }),
    kind: z.enum(Object.keys(LINK_KINDS) as [LinkKind, ...LinkKind[]], { message: 'Use blocks, blockedBy, relates, duplicates or duplicatedBy.' }),
    target: z.string().trim().refine(v => z.uuid().safeParse(v).success || CODE.test(v), { message: 'Use the other issue’s id or code, e.g. TSK-212.' }),
  })
  .strict()
export type LinkBody = z.infer<typeof linkBody>

type Issue = { id: string; code: string; title: string; type: string; status: string; priority: string; projectId: string }
export type IssueLink = { id: string; kind: LinkKind; label: string; issue: Omit<Issue, 'projectId'> }

const source = alias(tasks, 'source')
const target = alias(tasks, 'target')
const issueOf = (t: typeof tasks | typeof source | typeof target) => ({ id: t.id, code: t.code, title: t.title, type: t.type, status: t.status, priority: t.priority, projectId: t.projectId })
const show = ({ projectId: _p, ...issue }: Issue) => issue

/** The issue's links, each read from its side, with the other issue. */
async function linksOf(db: Db | Tx, taskId: string): Promise<IssueLink[]> {
  const rows = await db
    .select({ id: taskLinks.id, type: taskLinks.linkType, source: issueOf(source), target: issueOf(target) })
    .from(taskLinks)
    .innerJoin(source, eq(source.id, taskLinks.sourceTaskId))
    .innerJoin(target, eq(target.id, taskLinks.targetTaskId))
    .where(or(eq(taskLinks.sourceTaskId, taskId), eq(taskLinks.targetTaskId, taskId)))
    .orderBy(asc(taskLinks.createdAt), asc(taskLinks.id))
  return rows.map(r => {
    const mine = r.source.id === taskId
    const kind: LinkKind = mine ? r.type : INVERSE[r.type]
    return { id: r.id, kind, label: LINK_KINDS[kind], issue: show(mine ? r.target : r.source) }
  })
}

export async function listLinks(db: Db, taskId: string) {
  const [task] = await db.select({ id: tasks.id, code: tasks.code }).from(tasks).where(eq(tasks.id, taskId))
  return task ? { data: { task, items: await linksOf(db, taskId) } } : null
}

export type LinkResult =
  | { kind: 'not_found' }
  | { kind: 'invalid'; errors: Record<string, string> }
  | { kind: 'conflict'; code: string; message: string }
  | { kind: 'ok'; data: { link: IssueLink; items: IssueLink[] } }

const isUniqueViolation = (error: unknown) => {
  const e = error as { code?: string; cause?: { code?: string } }
  return (e.cause ?? e).code === '23505'
}

/** Links the issue to another one, as `kind` reads from this issue. */
export async function addLink(db: Db, taskId: string, body: LinkBody): Promise<LinkResult> {
  try {
    return await db.transaction(async (tx): Promise<LinkResult> => {
      const [other] = await tx
        .select(issueOf(tasks))
        .from(tasks)
        .where(z.uuid().safeParse(body.target).success ? eq(tasks.id, body.target) : eq(tasks.code, body.target))
      // Both issues locked in one order, so two people linking the same pair cannot deadlock.
      if (other) await tx.select({ id: tasks.id }).from(tasks).where(inArray(tasks.id, [taskId, other.id])).orderBy(asc(tasks.id)).for('update')
      const access = await taskForEdit(tx, taskId, body.changedBy)
      if (access.kind === 'not_found') return access
      if (access.kind === 'refused') return { kind: 'invalid', errors: { [access.field]: access.message } }
      const { task } = access
      if (!other) return { kind: 'invalid', errors: { target: `No issue ${body.target}.` } }
      if (other.id === task.id) return { kind: 'invalid', errors: { target: 'An issue cannot be linked to itself.' } }

      // Linking shows the other issue's title on this one, so the person must be able to see it.
      const [person] = await tx
        .select({ globalRole: users.globalRole, projectRole: projectMembers.projectRole })
        .from(users)
        .leftJoin(projectMembers, and(eq(projectMembers.userId, users.id), eq(projectMembers.projectId, other.projectId)))
        .where(eq(users.id, body.changedBy))
      const vendor = person.globalRole === 'vendor' || person.projectRole === 'vendor'
      if (vendor) {
        const [assigned] = await tx.select({ assigneeId: tasks.assigneeId }).from(tasks).where(eq(tasks.id, other.id))
        if (assigned.assigneeId !== body.changedBy) return { kind: 'invalid', errors: { target: `${other.code} is not shared with you.` } }
      }

      const existing = await linksOf(tx, task.id)
      if (existing.some(l => l.issue.id === other.id)) return { kind: 'conflict', code: 'already_linked', message: `${task.code} and ${other.code} are already linked.` }

      const stored = STORED[body.kind]
      const [row] = await tx
        .insert(taskLinks)
        .values({ sourceTaskId: stored.fromIsSource ? task.id : other.id, targetTaskId: stored.fromIsSource ? other.id : task.id, linkType: stored.type, createdBy: body.changedBy })
        .returning({ id: taskLinks.id })
      const back = INVERSE[body.kind]
      const entry = (on: { id: string; projectId: string }, kind: LinkKind, code: string): ActivityEntry => ({
        projectId: on.projectId, entityType: 'task', entityId: on.id, action: 'link', summary: `Linked: ${LINK_KINDS[kind].toLowerCase()} ${code}`, actorId: body.changedBy, after: { linkId: row.id, kind, code },
      })
      await logActivity(tx, [entry(task, body.kind, other.code), entry(other, back, task.code)])
      const items = await linksOf(tx, task.id)
      return { kind: 'ok', data: { link: items.find(l => l.id === row.id)!, items } }
    })
  } catch (error) {
    if (isUniqueViolation(error)) return { kind: 'conflict', code: 'already_linked', message: 'These issues are already linked.' }
    throw error
  }
}

export type UnlinkResult = { kind: 'not_found' } | { kind: 'invalid'; errors: Record<string, string> } | { kind: 'ok'; data: { items: IssueLink[] } }

/** Removes one of the issue's links; logged on both issues as "Link to … removed". */
export async function removeLink(db: Db, taskId: string, linkId: string, changedBy: string): Promise<UnlinkResult> {
  return db.transaction(async (tx): Promise<UnlinkResult> => {
    const access = await taskForEdit(tx, taskId, changedBy)
    if (access.kind === 'not_found') return access
    if (access.kind === 'refused') return { kind: 'invalid', errors: { [access.field]: access.message } }
    const { task } = access
    const link = (await linksOf(tx, task.id)).find(l => l.id === linkId)
    if (!link) return { kind: 'not_found' }
    await tx.delete(taskLinks).where(eq(taskLinks.id, linkId))
    const [other] = await tx.select({ id: tasks.id, projectId: tasks.projectId }).from(tasks).where(eq(tasks.id, link.issue.id))
    const entry = (on: { id: string; projectId: string }, code: string): ActivityEntry => ({
      projectId: on.projectId, entityType: 'task', entityId: on.id, action: 'link', summary: `Link to ${code} removed`, actorId: changedBy, before: { linkId, kind: link.kind },
    })
    await logActivity(tx, [entry(task, link.issue.code), entry(other, task.code)])
    return { kind: 'ok', data: { items: await linksOf(tx, task.id) } }
  })
}
