import { sql } from 'drizzle-orm'
import { bigint, boolean, check, foreignKey, index, integer, jsonb, pgTable, text, timestamp, uniqueIndex, uuid, varchar } from 'drizzle-orm/pg-core'
import { id, timestamps } from './columns'
import { activityEntity, taskLinkType } from './enums'
import { projects } from './projects'
import { users } from './users'
import { tasks } from './workBreakdown'

// Issue / Task Detail (PRD Modul 8; §6 task_links, comments, attachments, activity_logs).
//
// Around a task: its acceptance criteria as a checklist, links to other issues, the discussion with
// @mentions, attached files and the activity log. The Done rule (rule 2) reads sub-tasks from
// tasks.parent_task_id and open Urgent bugs under the task or linked to it either way.

/**
 * Acceptance criteria of an issue as a checklist, in order. met_by / met_at: who ticked it and
 * when, set exactly while it is met.
 */
export const taskAcceptanceCriteria = pgTable(
  'task_acceptance_criteria',
  {
    id: id(),
    taskId: uuid('task_id').notNull().references(() => tasks.id, { onDelete: 'cascade' }),
    text: text('text').notNull(),
    orderIndex: integer('order_index').notNull().default(0),
    isMet: boolean('is_met').notNull().default(false),
    metBy: uuid('met_by').references(() => users.id, { onDelete: 'restrict' }),
    metAt: timestamp('met_at', { withTimezone: true }),
    ...timestamps,
  },
  t => [
    index('task_acceptance_criteria_task_idx').on(t.taskId, t.orderIndex),
    check('task_acceptance_criteria_text_present', sql`btrim(${t.text}) <> ''`),
    check('task_acceptance_criteria_order_index', sql`${t.orderIndex} >= 0`),
    check('task_acceptance_criteria_met', sql`${t.isMet} = (${t.metBy} is not null) and ${t.isMet} = (${t.metAt} is not null)`),
  ],
)

/**
 * Links between issues, one row per pair: source blocks / relates to / duplicates target. Issues of
 * different projects may be linked. A pair is linked once, whatever the type or direction.
 */
export const taskLinks = pgTable(
  'task_links',
  {
    id: id(),
    sourceTaskId: uuid('source_task_id').notNull().references(() => tasks.id, { onDelete: 'cascade' }),
    targetTaskId: uuid('target_task_id').notNull().references(() => tasks.id, { onDelete: 'cascade' }),
    linkType: taskLinkType('link_type').notNull(),
    createdBy: uuid('created_by').references(() => users.id, { onDelete: 'set null' }),
    ...timestamps,
  },
  t => [
    uniqueIndex('task_links_pair_uq').using('btree', sql`least(${t.sourceTaskId}, ${t.targetTaskId})`, sql`greatest(${t.sourceTaskId}, ${t.targetTaskId})`),
    index('task_links_target_idx').on(t.targetTaskId),
    check('task_links_not_self', sql`${t.sourceTaskId} <> ${t.targetTaskId}`),
  ],
)

/** Discussion on an issue. mentions: ids of the people @mentioned in the body, for notifications. */
export const comments = pgTable(
  'comments',
  {
    id: id(),
    taskId: uuid('task_id').notNull().references(() => tasks.id, { onDelete: 'cascade' }),
    authorId: uuid('author_id').notNull().references(() => users.id, { onDelete: 'restrict' }),
    body: text('body').notNull(),
    mentions: jsonb('mentions').$type<string[]>().notNull().default([]),
    ...timestamps,
  },
  t => [
    index('comments_task_idx').on(t.taskId, t.createdAt),
    index('comments_author_idx').on(t.authorId),
    check('comments_body_present', sql`btrim(${t.body}) <> ''`),
    check('comments_mentions_array', sql`jsonb_typeof(${t.mentions}) = 'array'`),
  ],
)

/**
 * Files of a project, attached to one of its issues or to the project itself (documents such as
 * FSD and UISS). file_url: where the object storage keeps it; the file type shown comes from the name.
 */
export const attachments = pgTable(
  'attachments',
  {
    id: id(),
    projectId: uuid('project_id').notNull().references(() => projects.id, { onDelete: 'cascade' }),
    taskId: uuid('task_id'),
    fileName: varchar('file_name', { length: 255 }).notNull(),
    fileUrl: text('file_url').notNull(),
    fileSize: bigint('file_size', { mode: 'number' }).notNull(),
    mimeType: varchar('mime_type', { length: 127 }),
    uploadedBy: uuid('uploaded_by').notNull().references(() => users.id, { onDelete: 'restrict' }),
    ...timestamps,
  },
  t => [
    foreignKey({ name: 'attachments_task_fk', columns: [t.projectId, t.taskId], foreignColumns: [tasks.projectId, tasks.id] }).onDelete('cascade'),
    index('attachments_task_idx').on(t.taskId),
    index('attachments_project_idx').on(t.projectId),
    check('attachments_file_name_present', sql`btrim(${t.fileName}) <> ''`),
    check('attachments_file_url_present', sql`btrim(${t.fileUrl}) <> ''`),
    check('attachments_file_size', sql`${t.fileSize} >= 0`),
  ],
)

/**
 * Audit trail (PRD rule 4, NFR): what changed on a record, by whom and when. Append-only: a row is
 * never updated (a trigger refuses it); rows go only with their project. summary: the line the
 * activity timeline shows, e.g. "Status Open → Done"; before / after: the changed values.
 * action: what happened, e.g. created, status, field, comment, attachment, link, criteria, refused.
 */
export const activityLogs = pgTable(
  'activity_logs',
  {
    id: id(),
    projectId: uuid('project_id').notNull().references(() => projects.id, { onDelete: 'cascade' }),
    entityType: activityEntity('entity_type').notNull(),
    entityId: uuid('entity_id').notNull(),
    action: varchar('action', { length: 40 }).notNull(),
    summary: text('summary').notNull(),
    actorId: uuid('actor_id').references(() => users.id, { onDelete: 'restrict' }),
    before: jsonb('before'),
    after: jsonb('after'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  t => [
    index('activity_logs_entity_idx').on(t.entityType, t.entityId, t.createdAt),
    index('activity_logs_project_idx').on(t.projectId, t.createdAt),
    index('activity_logs_actor_idx').on(t.actorId),
    check('activity_logs_action_format', sql`${t.action} ~ '^[a-z][a-z_-]*$'`),
    check('activity_logs_summary_present', sql`btrim(${t.summary}) <> ''`),
  ],
)
