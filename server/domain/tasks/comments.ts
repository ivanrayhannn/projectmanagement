import { and, asc, eq, inArray } from 'drizzle-orm'
import { z } from 'zod'
import type { Db } from '../../db/client'
import { comments, projectMembers, tasks, users } from '../../db/schema'
import { logActivity } from '../activity/log'
import { notifyMention } from '../notifications/notify'
import { taskForEdit } from './access'

// Discussion on an issue with @mentions (src/components/records/Comments.jsx). The body is the
// description's Markdown subset, up to 2000 characters. `mentions` are the people the author picked
// after "@": each must be an active person who can see the issue (a vendor sees only the issues
// assigned to them). Everyone mentioned except the author is notified in-app and by email, in the
// same transaction (PRD: notification on mention); the answer lists them.

export const COMMENT_MAX = 2000
export const MENTIONS_MAX = 50

/** Body of POST /api/tasks/{taskId}/comments. */
export const commentBody = z
  .object({
    authorId: z.uuid({ message: 'Use the id of the person writing.' }),
    body: z
      .string()
      .trim()
      .min(1, { message: 'Write the comment first.' })
      .max(COMMENT_MAX, { message: `Keep a comment to ${COMMENT_MAX} characters.` }),
    mentions: z.array(z.uuid({ message: 'Use the ids of the people mentioned.' })).max(MENTIONS_MAX, { message: `Mention at most ${MENTIONS_MAX} people.` }).default([]),
  })
  .strict()
export type CommentBody = z.infer<typeof commentBody>

type Person = { id: string; name: string }
export type Comment = { id: string; body: string; author: Person; mentions: Person[]; createdAt: string }

export type CommentResult =
  | { kind: 'not_found' }
  | { kind: 'invalid'; errors: Record<string, string> }
  | { kind: 'ok'; data: { comment: Comment; notify: Person[] } }

/** The issue's comments, oldest first, with the people mentioned; or null for an unknown task. */
export async function listComments(db: Db, taskId: string) {
  const [task] = await db.select({ id: tasks.id, code: tasks.code }).from(tasks).where(eq(tasks.id, taskId))
  if (!task) return null
  const rows = await db
    .select({ id: comments.id, body: comments.body, mentions: comments.mentions, createdAt: comments.createdAt, author: { id: users.id, name: users.name } })
    .from(comments)
    .innerJoin(users, eq(users.id, comments.authorId))
    .where(eq(comments.taskId, taskId))
    .orderBy(asc(comments.createdAt), asc(comments.id))
  const ids = [...new Set(rows.flatMap(r => r.mentions))]
  const people = ids.length ? await db.select({ id: users.id, name: users.name }).from(users).where(inArray(users.id, ids)) : []
  const byId = new Map(people.map(p => [p.id, p]))
  const items: Comment[] = rows.map(r => ({
    id: r.id,
    body: r.body,
    author: r.author,
    mentions: r.mentions.map(id => byId.get(id)).filter((p): p is Person => Boolean(p)),
    createdAt: r.createdAt.toISOString(),
  }))
  return { data: { task, total: items.length, items } }
}

/** Posts a comment by a person who may change the issue, and logs "Commented". */
export async function addComment(db: Db, taskId: string, body: CommentBody): Promise<CommentResult> {
  return db.transaction(async (tx): Promise<CommentResult> => {
    const access = await taskForEdit(tx, taskId, body.authorId, 'authorId')
    if (access.kind === 'not_found') return access
    if (access.kind === 'refused') return { kind: 'invalid', errors: { [access.field]: access.message } }
    const { task } = access

    const mentionIds = [...new Set(body.mentions)]
    const found = mentionIds.length
      ? await tx
          .select({ id: users.id, name: users.name, globalRole: users.globalRole, projectRole: projectMembers.projectRole })
          .from(users)
          .leftJoin(projectMembers, and(eq(projectMembers.userId, users.id), eq(projectMembers.projectId, task.projectId)))
          .where(and(inArray(users.id, mentionIds), eq(users.isActive, true)))
      : []
    const byId = new Map(found.map(p => [p.id, p]))
    const errors: Record<string, string> = {}
    body.mentions.forEach((id, index) => {
      const person = byId.get(id)
      if (!person) errors[`mentions.${index}`] = 'No active person with this id.'
      else if ((person.globalRole === 'vendor' || person.projectRole === 'vendor') && task.assigneeId !== id) {
        errors[`mentions.${index}`] = `${person.name} cannot see ${task.code}: a vendor sees only the issues assigned to them.`
      }
    })
    if (Object.keys(errors).length) return { kind: 'invalid', errors }

    const [saved] = await tx.insert(comments).values({ taskId: task.id, authorId: body.authorId, body: body.body, mentions: mentionIds }).returning()
    const [author] = await tx.select({ id: users.id, name: users.name }).from(users).where(eq(users.id, body.authorId))
    const mentions = mentionIds.map(id => ({ id, name: byId.get(id)!.name }))
    await logActivity(tx, [
      { projectId: task.projectId, entityType: 'task', entityId: task.id, action: 'comment', summary: 'Commented', actorId: body.authorId, after: { commentId: saved.id, mentions: mentionIds } },
    ])
    const notify = mentions.filter(p => p.id !== body.authorId)
    await notifyMention(tx, { commentId: saved.id, task, author, people: notify, body: saved.body })
    return { kind: 'ok', data: { comment: { id: saved.id, body: saved.body, author, mentions, createdAt: saved.createdAt.toISOString() }, notify } }
  })
}
