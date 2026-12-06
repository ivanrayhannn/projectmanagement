import { sql } from 'drizzle-orm'
import { boolean, check, index, integer, pgTable, text, timestamp, uniqueIndex, uuid, varchar } from 'drizzle-orm/pg-core'
import { id } from './columns'
import { notificationChannel } from './enums'
import { projects } from './projects'
import { users } from './users'

/**
 * Notifications to a person, one row per channel (PRD §6 notifications). In-app rows show in the
 * topbar bell (is_read); email rows are an outbox: sent_at stays empty until the mail job delivers
 * them, attempts and last_error record failed tries. type: what it is about, e.g. "mention";
 * source_id: the record that caused it (a comment), so the same event never notifies twice.
 * link_url: the app link that opens the record, e.g. "#/board?task=TSK-212".
 */
export const notifications = pgTable(
  'notifications',
  {
    id: id(),
    userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
    projectId: uuid('project_id').references(() => projects.id, { onDelete: 'cascade' }),
    type: varchar('type', { length: 40 }).notNull(),
    sourceId: uuid('source_id'),
    channel: notificationChannel('channel').notNull(),
    title: varchar('title', { length: 200 }).notNull(),
    body: text('body'),
    linkUrl: text('link_url'),
    isRead: boolean('is_read').notNull().default(false),
    sentAt: timestamp('sent_at', { withTimezone: true }),
    attempts: integer('attempts').notNull().default(0),
    lastError: text('last_error'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  t => [
    uniqueIndex('notifications_event_uq').on(t.userId, t.channel, t.type, t.sourceId),
    index('notifications_inbox_idx').on(t.userId, t.channel, t.isRead, t.createdAt),
    index('notifications_outbox_idx').on(t.createdAt).where(sql`${t.channel} = 'email' and ${t.sentAt} is null`),
    check('notifications_type_format', sql`${t.type} ~ '^[a-z][a-z_-]*$'`),
    check('notifications_title_present', sql`btrim(${t.title}) <> ''`),
    check('notifications_attempts', sql`${t.attempts} >= 0`),
  ],
)
