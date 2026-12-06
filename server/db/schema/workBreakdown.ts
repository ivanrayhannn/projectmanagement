import { sql } from 'drizzle-orm'
import { check, date, foreignKey, index, integer, numeric, pgTable, text, timestamp, unique, uniqueIndex, uuid, varchar } from 'drizzle-orm/pg-core'
import { id, timestamps } from './columns'
import { documentKind, functionComplexity, functionStatus, functionType, taskPriority, taskStatus, taskType } from './enums'
import { projects } from './projects'
import { users } from './users'

// Work breakdown: Project > Module > Function > Sub-function > Task (PRD §6).
// Children always belong to the same project as their parent: the foreign keys to modules,
// parent functions, functions and parent tasks include project_id, so a row can never point
// into another project.
//
// progress_percent of a parent (function with sub-functions, module) is the man-day weighted
// average of its children (PRD rule 1), kept up to date by the domain layer; a parent's own
// estimate_mandays stays 0 and its man-days are the sum of its sub-functions.

const percent = (name: string) => numeric(name, { precision: 5, scale: 2, mode: 'number' })
const hours = (name: string) => numeric(name, { precision: 7, scale: 1, mode: 'number' })

/** Modules of a project, level 2 of the hierarchy. Names are unique per project, ignoring case. */
export const modules = pgTable(
  'modules',
  {
    id: id(),
    projectId: uuid('project_id').notNull().references(() => projects.id, { onDelete: 'cascade' }),
    name: varchar('name', { length: 120 }).notNull(),
    description: text('description'),
    orderIndex: integer('order_index').notNull().default(0),
    progressPercent: percent('progress_percent').notNull().default(0),
    ...timestamps,
  },
  t => [
    unique('modules_project_id_uq').on(t.projectId, t.id),
    uniqueIndex('modules_project_name_uq').on(t.projectId, sql`lower(${t.name})`),
    index('modules_project_order_idx').on(t.projectId, t.orderIndex),
    check('modules_name_present', sql`btrim(${t.name}) <> ''`),
    check('modules_order_index', sql`${t.orderIndex} >= 0`),
    check('modules_progress_range', sql`${t.progressPercent} between 0 and 100`),
  ],
)

/**
 * The Function List: functions of a module, and sub-functions one level below (parent_function_id).
 * Codes are upper case and unique per project, e.g. CRM-LD-01 and CRM-LD-01.1.
 * doc_*: the latest FSD, UISS or TSD of the function; doc_url once attachments exist.
 */
export const functions = pgTable(
  'functions',
  {
    id: id(),
    projectId: uuid('project_id').notNull().references(() => projects.id, { onDelete: 'cascade' }),
    moduleId: uuid('module_id').notNull(),
    parentFunctionId: uuid('parent_function_id'),
    functionCode: varchar('function_code', { length: 24 }).notNull(),
    name: varchar('name', { length: 120 }).notNull(),
    description: text('description'),
    type: functionType('type').notNull(),
    complexity: functionComplexity('complexity').notNull(),
    // Steps of 0.5; 0 on a function with sub-functions.
    estimateMandays: numeric('estimate_mandays', { precision: 5, scale: 1, mode: 'number' }).notNull().default(0),
    picId: uuid('pic_id').notNull().references(() => users.id, { onDelete: 'restrict' }),
    status: functionStatus('status').notNull().default('not-started'),
    progressPercent: percent('progress_percent').notNull().default(0),
    docKind: documentKind('doc_kind'),
    docName: varchar('doc_name', { length: 200 }),
    docVersion: varchar('doc_version', { length: 16 }),
    docUrl: text('doc_url'),
    ...timestamps,
  },
  t => [
    unique('functions_project_id_uq').on(t.projectId, t.id),
    unique('functions_project_code_uq').on(t.projectId, t.functionCode),
    foreignKey({ name: 'functions_module_fk', columns: [t.projectId, t.moduleId], foreignColumns: [modules.projectId, modules.id] }).onDelete('no action'),
    foreignKey({ name: 'functions_parent_fk', columns: [t.projectId, t.parentFunctionId], foreignColumns: [t.projectId, t.id] }).onDelete('no action'),
    index('functions_module_idx').on(t.moduleId),
    index('functions_parent_idx').on(t.parentFunctionId),
    index('functions_pic_idx').on(t.picId),
    check('functions_code_format', sql`${t.functionCode} ~ '^[A-Z0-9][A-Z0-9.-]{1,23}$'`),
    check('functions_name_present', sql`btrim(${t.name}) <> ''`),
    check('functions_not_own_parent', sql`${t.parentFunctionId} <> ${t.id}`),
    check('functions_mandays', sql`${t.estimateMandays} between 0 and 250 and ${t.estimateMandays} * 2 = trunc(${t.estimateMandays} * 2)`),
    check('functions_progress_range', sql`${t.progressPercent} between 0 and 100`),
    // Done is 100%, Not started is 0% (the Function List's own rule).
    check('functions_status_progress', sql`(${t.status} <> 'done' or ${t.progressPercent} = 100) and (${t.status} <> 'not-started' or ${t.progressPercent} = 0)`),
    check('functions_doc_complete', sql`(${t.docKind} is null) = (${t.docName} is null) and (${t.docKind} is null) = (${t.docVersion} is null)`),
    check('functions_doc_version_format', sql`${t.docVersion} ~ '^[0-9]+(\\.[0-9]+){0,2}$'`),
  ],
)

/**
 * Tasks, bugs and change requests of a project, optionally under a function and a parent task.
 * code: the board's key, e.g. TSK-212. closed_at is set exactly when the task is done.
 * Sprint, kanban column and test case links come with those modules' migrations; acceptance
 * criteria, links, comments and attachments are in taskDetail.ts.
 */
export const tasks = pgTable(
  'tasks',
  {
    id: id(),
    code: varchar('code', { length: 24 }).notNull().unique(),
    projectId: uuid('project_id').notNull().references(() => projects.id, { onDelete: 'cascade' }),
    functionId: uuid('function_id'),
    parentTaskId: uuid('parent_task_id'),
    type: taskType('type').notNull().default('Task'),
    title: varchar('title', { length: 200 }).notNull(),
    description: text('description'),
    status: taskStatus('status').notNull().default('open'),
    priority: taskPriority('priority').notNull().default('Medium'),
    assigneeId: uuid('assignee_id').references(() => users.id, { onDelete: 'set null' }),
    reporterId: uuid('reporter_id').references(() => users.id, { onDelete: 'set null' }),
    estimateHours: hours('estimate_hours'),
    actualHours: hours('actual_hours').notNull().default(0),
    storyPoint: integer('story_point'),
    dueDate: date('due_date'),
    progressPercent: percent('progress_percent').notNull().default(0),
    // Why a pending task waits, shown on the board.
    blocker: text('blocker'),
    closedAt: timestamp('closed_at', { withTimezone: true }),
    ...timestamps,
  },
  t => [
    unique('tasks_project_id_uq').on(t.projectId, t.id),
    foreignKey({ name: 'tasks_function_fk', columns: [t.projectId, t.functionId], foreignColumns: [functions.projectId, functions.id] }).onDelete('no action'),
    foreignKey({ name: 'tasks_parent_fk', columns: [t.projectId, t.parentTaskId], foreignColumns: [t.projectId, t.id] }).onDelete('no action'),
    index('tasks_project_status_idx').on(t.projectId, t.status),
    index('tasks_function_idx').on(t.functionId),
    index('tasks_parent_idx').on(t.parentTaskId),
    index('tasks_assignee_status_idx').on(t.assigneeId, t.status),
    index('tasks_due_open_idx').on(t.dueDate).where(sql`${t.status} <> 'done'`),
    check('tasks_code_format', sql`${t.code} ~ '^[A-Z][A-Z0-9]{1,9}-[0-9]{1,10}$'`),
    check('tasks_title_present', sql`btrim(${t.title}) <> ''`),
    check('tasks_not_own_parent', sql`${t.parentTaskId} <> ${t.id}`),
    check('tasks_hours', sql`${t.estimateHours} >= 0 and ${t.actualHours} >= 0`),
    check('tasks_story_point', sql`${t.storyPoint} >= 0`),
    check('tasks_progress_range', sql`${t.progressPercent} between 0 and 100`),
    check('tasks_closed_when_done', sql`(${t.status} = 'done') = (${t.closedAt} is not null)`),
  ],
)
