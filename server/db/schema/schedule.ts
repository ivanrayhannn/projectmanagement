import { sql } from 'drizzle-orm'
import { boolean, check, date, foreignKey, index, integer, jsonb, numeric, pgTable, text, timestamp, unique, uniqueIndex, uuid, varchar } from 'drizzle-orm/pg-core'
import { id, timestamps } from './columns'
import { dependencyType, revisionStatus, schedulePhase } from './enums'
import { projects } from './projects'
import { users } from './users'
import { functions, tasks } from './workBreakdown'

// Master Schedule (PRD §6 gantt_items, schedule_revisions, holidays; business rules 3 and 5).
//
// A schedule is a list of items per project, grouped by phase. Each item keeps its baseline dates
// (what was approved) and its actual dates (what happened); forecasts, variance and the critical
// path are worked out by the domain layer from these and the work-day calendar.
//
// The baseline only changes through a revision: a request with the dates each item moves from and
// to, approved or rejected by a PM (rule 3). Approving revision vN writes its dates into the items
// and sets their baseline_version to N, so every item names the approved revision its dates come from.
// Rows never point into another project: links to functions, tasks, other items and revisions
// include project_id.

const percent = (name: string) => numeric(name, { precision: 5, scale: 2, mode: 'number' })

/**
 * Revisions of a project's baseline, numbered v1, v2, … per project. v1 is the first baseline.
 * changes: what the revision moves, [{ itemId, name, from: { start, end }, to: { start, end } }]
 * (the PRD's snapshot). decided_by / decided_at: the PM who approved or rejected it, and when.
 * At most one revision per project waits for a decision at a time.
 */
export const scheduleRevisions = pgTable(
  'schedule_revisions',
  {
    id: id(),
    projectId: uuid('project_id').notNull().references(() => projects.id, { onDelete: 'cascade' }),
    version: integer('version').notNull(),
    reason: text('reason').notNull(),
    status: revisionStatus('status').notNull().default('Pending'),
    changes: jsonb('changes').notNull().default(sql`'[]'::jsonb`),
    requestedBy: uuid('requested_by').notNull().references(() => users.id, { onDelete: 'restrict' }),
    requestedAt: timestamp('requested_at', { withTimezone: true }).notNull().defaultNow(),
    decidedBy: uuid('decided_by').references(() => users.id, { onDelete: 'restrict' }),
    decidedAt: timestamp('decided_at', { withTimezone: true }),
    // Why it was approved or rejected, shown in the revision history.
    decisionNote: text('decision_note'),
    ...timestamps,
  },
  t => [
    unique('schedule_revisions_project_version_uq').on(t.projectId, t.version),
    uniqueIndex('schedule_revisions_one_pending_uq').on(t.projectId).where(sql`${t.status} = 'Pending'`),
    index('schedule_revisions_requested_by_idx').on(t.requestedBy),
    index('schedule_revisions_decided_by_idx').on(t.decidedBy),
    check('schedule_revisions_version', sql`${t.version} >= 1`),
    check('schedule_revisions_reason_present', sql`btrim(${t.reason}) <> ''`),
    check('schedule_revisions_changes_array', sql`jsonb_typeof(${t.changes}) = 'array'`),
    // A decision has a who and a when; a pending request has neither.
    check('schedule_revisions_decision', sql`(${t.status} = 'Pending') = (${t.decidedBy} is null) and (${t.status} = 'Pending') = (${t.decidedAt} is null)`),
  ],
)

/**
 * Items of the Master Schedule: work bars and milestones, grouped by phase.
 * function_id or task_id (at most one) links a Development item to the Function List or a task;
 * such an item takes its progress from that row, others keep their own progress_percent.
 * depends_on_id + dependency_type: the predecessor and how they connect (FS, SS, FF).
 * duration_days: work days of effort, set when a revision moves the dates; null means the
 * baseline's own work-day count. baseline_version: the approved revision the baseline dates come
 * from; null while the schedule is a draft without an approved baseline.
 * is_critical_path: cached by the domain layer when the schedule changes, for list queries.
 */
export const ganttItems = pgTable(
  'gantt_items',
  {
    id: id(),
    projectId: uuid('project_id').notNull().references(() => projects.id, { onDelete: 'cascade' }),
    phase: schedulePhase('phase').notNull(),
    name: varchar('name', { length: 160 }).notNull(),
    orderIndex: integer('order_index').notNull().default(0),
    functionId: uuid('function_id'),
    taskId: uuid('task_id'),
    baselineStart: date('baseline_start').notNull(),
    baselineEnd: date('baseline_end').notNull(),
    actualStart: date('actual_start'),
    actualEnd: date('actual_end'),
    durationDays: integer('duration_days'),
    progressPercent: percent('progress_percent').notNull().default(0),
    isMilestone: boolean('is_milestone').notNull().default(false),
    dependsOnId: uuid('depends_on_id'),
    dependencyType: dependencyType('dependency_type'),
    isCriticalPath: boolean('is_critical_path').notNull().default(false),
    baselineVersion: integer('baseline_version'),
    ...timestamps,
  },
  t => [
    unique('gantt_items_project_id_uq').on(t.projectId, t.id),
    foreignKey({ name: 'gantt_items_function_fk', columns: [t.projectId, t.functionId], foreignColumns: [functions.projectId, functions.id] }).onDelete('no action'),
    foreignKey({ name: 'gantt_items_task_fk', columns: [t.projectId, t.taskId], foreignColumns: [tasks.projectId, tasks.id] }).onDelete('no action'),
    foreignKey({ name: 'gantt_items_depends_on_fk', columns: [t.projectId, t.dependsOnId], foreignColumns: [t.projectId, t.id] }).onDelete('no action'),
    foreignKey({ name: 'gantt_items_baseline_fk', columns: [t.projectId, t.baselineVersion], foreignColumns: [scheduleRevisions.projectId, scheduleRevisions.version] }).onDelete('no action'),
    index('gantt_items_project_phase_idx').on(t.projectId, t.phase, t.orderIndex),
    index('gantt_items_function_idx').on(t.functionId),
    index('gantt_items_task_idx').on(t.taskId),
    index('gantt_items_depends_on_idx').on(t.dependsOnId),
    check('gantt_items_name_present', sql`btrim(${t.name}) <> ''`),
    check('gantt_items_order_index', sql`${t.orderIndex} >= 0`),
    check('gantt_items_one_link', sql`num_nonnulls(${t.functionId}, ${t.taskId}) <= 1`),
    check('gantt_items_baseline_order', sql`${t.baselineEnd} >= ${t.baselineStart}`),
    // An actual end needs an actual start, on or after it.
    check('gantt_items_actual_order', sql`${t.actualEnd} is null or (${t.actualStart} is not null and ${t.actualEnd} >= ${t.actualStart})`),
    // A milestone is a single day, planned and actual, with no effort.
    check('gantt_items_milestone_day', sql`not ${t.isMilestone} or (${t.baselineStart} = ${t.baselineEnd} and (${t.actualEnd} is null or ${t.actualEnd} = ${t.actualStart}) and coalesce(${t.durationDays}, 0) = 0)`),
    check('gantt_items_duration', sql`${t.durationDays} >= 0`),
    check('gantt_items_progress_range', sql`${t.progressPercent} between 0 and 100`),
    // An item with its own progress is 100% once it has an actual end.
    check('gantt_items_finished_progress', sql`${t.functionId} is not null or ${t.taskId} is not null or ${t.actualEnd} is null or ${t.progressPercent} = 100`),
    check('gantt_items_dependency_complete', sql`(${t.dependsOnId} is null) = (${t.dependencyType} is null)`),
    check('gantt_items_not_own_predecessor', sql`${t.dependsOnId} <> ${t.id}`),
    check('gantt_items_baseline_version', sql`${t.baselineVersion} >= 1`),
  ],
)

/**
 * Days off for the work-day calendar (rule 5): Saturdays and Sundays are never work days; these
 * add national holidays and company leave days (project_id null) or a project's own days off.
 */
export const holidays = pgTable(
  'holidays',
  {
    id: id(),
    holidayDate: date('holiday_date').notNull(),
    name: varchar('name', { length: 120 }).notNull(),
    isNational: boolean('is_national').notNull().default(true),
    projectId: uuid('project_id').references(() => projects.id, { onDelete: 'cascade' }),
    ...timestamps,
  },
  t => [
    uniqueIndex('holidays_company_date_uq').on(t.holidayDate).where(sql`${t.projectId} is null`),
    uniqueIndex('holidays_project_date_uq').on(t.projectId, t.holidayDate).where(sql`${t.projectId} is not null`),
    check('holidays_name_present', sql`btrim(${t.name}) <> ''`),
    // A national holiday is on every calendar, never only one project's.
    check('holidays_national_company_wide', sql`not ${t.isNational} or ${t.projectId} is null`),
  ],
)

export const PHASE_LABEL_MAX = 40

/**
 * A project's own names for the schedule phases (e.g. TMAP's UR, DR, PU … for Requirement, Design,
 * Development …). The phases stay the same seven, in the same order; only what they are called
 * changes. A phase without a row keeps its standard name.
 */
export const schedulePhaseNames = pgTable(
  'schedule_phase_names',
  {
    id: id(),
    projectId: uuid('project_id').notNull().references(() => projects.id, { onDelete: 'cascade' }),
    phase: schedulePhase('phase').notNull(),
    label: varchar('label', { length: PHASE_LABEL_MAX }).notNull(),
    ...timestamps,
  },
  t => [
    uniqueIndex('schedule_phase_names_phase_uq').on(t.projectId, t.phase),
    uniqueIndex('schedule_phase_names_label_uq').on(t.projectId, sql`lower(${t.label})`),
    check('schedule_phase_names_label_present', sql`btrim(${t.label}) <> '' and ${t.label} = btrim(${t.label})`),
  ],
)
