import { sql } from 'drizzle-orm'
import { boolean, check, index, integer, jsonb, pgTable, uniqueIndex, uuid, varchar } from 'drizzle-orm/pg-core'
import { id, timestamps } from './columns'
import { boardSwimlane, taskStatus } from './enums'
import { projects } from './projects'
import { users } from './users'

// Kanban Board (PRD Modul 6; §6 kanban_columns). Each column of a project's board shows one task
// status (src/data/kanban.js): the board owner renames, reorders and hides columns and sets a WIP
// limit, the most cards a column should hold. A card's column is its status, so tasks carry no
// column of their own, and a column cannot exist without a status. A project with no rows shows the
// default board (every status, in workflow order, no limits); a status missing from a saved setup
// is shown at the end. Colour comes from the status's tone on screen, so none is stored.

export const COLUMN_LABEL_MAX = 24
export const WIP_MAX = 99

export const kanbanColumns = pgTable(
  'kanban_columns',
  {
    id: id(),
    projectId: uuid('project_id').notNull().references(() => projects.id, { onDelete: 'cascade' }),
    status: taskStatus('mapped_status').notNull(),
    label: varchar('label', { length: COLUMN_LABEL_MAX }).notNull(),
    orderIndex: integer('order_index').notNull(),
    // null: no limit.
    wipLimit: integer('wip_limit'),
    isHidden: boolean('is_hidden').notNull().default(false),
    ...timestamps,
  },
  t => [
    uniqueIndex('kanban_columns_status_uq').on(t.projectId, t.status),
    uniqueIndex('kanban_columns_label_uq').on(t.projectId, sql`lower(${t.label})`),
    index('kanban_columns_order_idx').on(t.projectId, t.orderIndex),
    check('kanban_columns_label_present', sql`btrim(${t.label}) <> '' and ${t.label} = btrim(${t.label})`),
    check('kanban_columns_order_index', sql`${t.orderIndex} >= 0`),
    check('kanban_columns_wip_limit', sql`${t.wipLimit} is null or ${t.wipLimit} between 1 and ${sql.raw(String(WIP_MAX))}`),
  ],
)

/**
 * How each person likes a project's board: the swimlanes it is split into and the lanes they folded
 * under that grouping (lane ids: a person, a module, a priority, or `none` for Unassigned and
 * No module). One row per person and project; none means no swimlanes, nothing folded.
 */
export const boardPreferences = pgTable(
  'board_preferences',
  {
    id: id(),
    userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
    projectId: uuid('project_id').notNull().references(() => projects.id, { onDelete: 'cascade' }),
    swimlane: boardSwimlane('swimlane').notNull().default('none'),
    collapsedLanes: jsonb('collapsed_lanes').$type<string[]>().notNull().default([]),
    ...timestamps,
  },
  t => [
    uniqueIndex('board_preferences_person_uq').on(t.userId, t.projectId),
    check('board_preferences_collapsed_array', sql`jsonb_typeof(${t.collapsedLanes}) = 'array'`),
    check('board_preferences_nothing_folded_without_lanes', sql`${t.swimlane} <> 'none' or ${t.collapsedLanes} = '[]'::jsonb`),
  ],
)
