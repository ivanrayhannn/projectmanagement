import { and, count, desc, eq } from 'drizzle-orm'
import { z } from 'zod'
import type { Db, Tx } from '../../db/client'
import { notifications } from '../../db/schema'

// Notifications (PRD: email + in-app on a mention in a comment, among others). Each event writes one
// in-app row, shown in the topbar bell, and one email row, an outbox the mail job delivers. They are
// written in the transaction that made the event, so a comment never exists without its notices.

type Person = { id: string; name: string }

/** The app link that opens an issue's panel on the board. */
export const taskLink = (code: string) => `#/board?task=${encodeURIComponent(code)}`

/**
 * Notifies each person mentioned in a comment (the author excluded by the caller), in-app and by
 * email. The same comment never notifies a person twice on a channel.
 */
export async function notifyMention(
  tx: Tx,
  { commentId, task, author, people, body }: { commentId: string; task: { projectId: string; code: string; title: string }; author: Person; people: Person[]; body: string },
) {
  if (!people.length) return
  const notice = {
    projectId: task.projectId,
    type: 'mention',
    sourceId: commentId,
    title: `${author.name} mentioned you on ${task.code}`,
    body: `${task.code} ${task.title}\n\n${body}`,
    linkUrl: taskLink(task.code),
  }
  const now = new Date()
  await tx
    .insert(notifications)
    .values(people.flatMap(p => [
      { ...notice, userId: p.id, channel: 'in-app' as const, sentAt: now },
      { ...notice, userId: p.id, channel: 'email' as const },
    ]))
    .onConflictDoNothing()
}

/** Query of GET /api/users/{userId}/notifications. */
export const inboxQuery = z
  .object({
    unread: z.enum(['true', 'false'], { message: 'Use true or false.' }).optional(),
    limit: z.coerce.number({ message: 'Use a number.' }).int().min(1).max(100, { message: 'Ask for at most 100.' }).optional(),
  })
  .strict()

/** A person's in-app notifications, newest first, with the unread count for the bell. */
export async function inbox(db: Db, userId: string, query: z.infer<typeof inboxQuery>) {
  const mine = and(eq(notifications.userId, userId), eq(notifications.channel, 'in-app'))
  const items = await db
    .select({ id: notifications.id, type: notifications.type, title: notifications.title, body: notifications.body, linkUrl: notifications.linkUrl, isRead: notifications.isRead, createdAt: notifications.createdAt })
    .from(notifications)
    .where(query.unread === 'true' ? and(mine, eq(notifications.isRead, false)) : mine)
    .orderBy(desc(notifications.createdAt), desc(notifications.id))
    .limit(query.limit ?? 50)
  const [{ unread }] = await db.select({ unread: count() }).from(notifications).where(and(mine, eq(notifications.isRead, false)))
  return { unread, items: items.map(n => ({ ...n, createdAt: n.createdAt.toISOString() })) }
}

/** Marks one of a person's in-app notifications read (or unread again); null when it is not theirs. */
export async function markRead(db: Db, userId: string, notificationId: string, read: boolean) {
  const [row] = await db
    .update(notifications)
    .set({ isRead: read })
    .where(and(eq(notifications.id, notificationId), eq(notifications.userId, userId), eq(notifications.channel, 'in-app')))
    .returning({ id: notifications.id, isRead: notifications.isRead })
  return row ?? null
}

/** Marks all of a person's in-app notifications read; answers how many changed. */
export async function markAllRead(db: Db, userId: string) {
  const rows = await db
    .update(notifications)
    .set({ isRead: true })
    .where(and(eq(notifications.userId, userId), eq(notifications.channel, 'in-app'), eq(notifications.isRead, false)))
    .returning({ id: notifications.id })
  return rows.length
}
