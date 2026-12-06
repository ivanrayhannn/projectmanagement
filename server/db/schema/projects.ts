import { sql } from 'drizzle-orm'
import { boolean, check, date, index, integer, numeric, pgTable, text, timestamp, unique, uuid, varchar } from 'drizzle-orm/pg-core'
import { id, timestamps } from './columns'
import { projectCategory, projectMethodology, projectRole, projectStatus } from './enums'
import { users } from './users'

const percent = (name: string) => numeric(name, { precision: 5, scale: 2, mode: 'number' })

/** Projects of the portfolio. progress_percent is the man-day weighted actual progress (PRD rule 1). */
export const projects = pgTable(
  'projects',
  {
    id: id(),
    code: varchar('code', { length: 24 }).notNull().unique(),
    name: varchar('name', { length: 160 }).notNull(),
    description: text('description'),
    methodology: projectMethodology('methodology').notNull(),
    category: projectCategory('category').notNull().default('after-order'),
    status: projectStatus('status').notNull().default('on-track'),
    // One-line reason for the current status, shown on the dashboard.
    statusNote: text('status_note'),
    picId: uuid('pic_id').notNull().references(() => users.id, { onDelete: 'restrict' }),
    startDate: date('start_date').notNull(),
    targetGoLive: date('target_go_live').notNull(),
    progressPercent: percent('progress_percent').notNull().default(0),
    currency: varchar('currency', { length: 3 }).notNull().default('IDR'),
    createdBy: uuid('created_by').references(() => users.id, { onDelete: 'set null' }),
    ...timestamps,
  },
  t => [
    check('projects_code_format', sql`${t.code} ~ '^[A-Z0-9][A-Z0-9-]{1,23}$'`),
    check('projects_dates_order', sql`${t.targetGoLive} >= ${t.startDate}`),
    check('projects_progress_range', sql`${t.progressPercent} between 0 and 100`),
    check('projects_currency_format', sql`${t.currency} ~ '^[A-Z]{3}$'`),
    index('projects_status_idx').on(t.status),
    index('projects_pic_idx').on(t.picId),
  ],
)

/** Who works on a project, in which role, and how much of their time. */
export const projectMembers = pgTable(
  'project_members',
  {
    id: id(),
    projectId: uuid('project_id').notNull().references(() => projects.id, { onDelete: 'cascade' }),
    userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'restrict' }),
    projectRole: projectRole('project_role').notNull(),
    allocationPercent: percent('allocation_percent').notNull().default(100),
    ...timestamps,
  },
  t => [
    unique('project_members_project_user_uq').on(t.projectId, t.userId),
    check('project_members_allocation_range', sql`${t.allocationPercent} > 0 and ${t.allocationPercent} <= 100`),
    index('project_members_user_idx').on(t.userId),
  ],
)

/**
 * Read model for the Portfolio Dashboard: plan vs actual and task counts per project per day,
 * written by the KPI snapshot job (PRD §5) so the S-curve and KPIs never scan the task tables.
 */
export const projectProgressSnapshots = pgTable(
  'project_progress_snapshots',
  {
    id: id(),
    projectId: uuid('project_id').notNull().references(() => projects.id, { onDelete: 'cascade' }),
    snapshotDate: date('snapshot_date').notNull(),
    planPercent: percent('plan_percent').notNull(),
    actualPercent: percent('actual_percent').notNull(),
    // Null when the count was not recorded that day (e.g. history imported without task data),
    // so week-over-week deltas are never computed from a missing count.
    tasksTotal: integer('tasks_total'),
    tasksOverdue: integer('tasks_overdue'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  t => [
    unique('project_progress_snapshots_project_date_uq').on(t.projectId, t.snapshotDate),
    check('project_progress_snapshots_plan_range', sql`${t.planPercent} between 0 and 100`),
    check('project_progress_snapshots_actual_range', sql`${t.actualPercent} between 0 and 100`),
    check('project_progress_snapshots_tasks', sql`${t.tasksTotal} >= 0 and ${t.tasksOverdue} between 0 and ${t.tasksTotal}`),
    check('project_progress_snapshots_tasks_recorded', sql`(${t.tasksTotal} is null) = (${t.tasksOverdue} is null)`),
    index('project_progress_snapshots_date_idx').on(t.snapshotDate),
  ],
)

/** Recovery plan of an off-track project: ordered actions the PM commits to. */
export const projectRecoveryActions = pgTable(
  'project_recovery_actions',
  {
    id: id(),
    projectId: uuid('project_id').notNull().references(() => projects.id, { onDelete: 'cascade' }),
    orderIndex: integer('order_index').notNull(),
    action: text('action').notNull(),
    isDone: boolean('is_done').notNull().default(false),
    ...timestamps,
  },
  t => [
    unique('project_recovery_actions_order_uq').on(t.projectId, t.orderIndex),
    check('project_recovery_actions_action_length', sql`char_length(${t.action}) between 1 and 500`),
  ],
)
