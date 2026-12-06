import { and, asc, eq, inArray, type SQL } from 'drizzle-orm'
import { alias } from 'drizzle-orm/pg-core'
import { z } from 'zod'
import type { Db } from '../../db/client'
import { functions, modules, projects, tasks, users } from '../../db/schema'
import { NO_PERSON, seeRefusal, seesProject, standing } from '../access/policy'
import { jakartaToday } from '../portfolio/scope'
import { boardOf, type Board } from './columns'
import { NO_LANE, preferenceOf } from './preferences'

// The cards of a project's Kanban board (src/pages/task-board/TaskBoard.jsx), column by column and,
// with swimlanes, lane by lane (PRD Modul 6: swimlane by assignee, module or priority). Filters narrow
// the cards shown; the columns' card counts and WIP states stay about the whole column, as on the
// screen. A vendor sees only the cards assigned to them. Only lanes that hold a card are listed:
// people by name with Unassigned last, priorities Urgent to Low, modules in project order with
// "No module" last. In a column, cards go by priority, then due date (none last), then code.
// Without `lanes` the board opens as the person last left it (their saved preference), with the
// lanes they folded marked `collapsed`.

export const SWIMLANES = ['none', 'assignee', 'module', 'priority'] as const
const PRIORITIES = ['Urgent', 'High', 'Medium', 'Low'] as const

/** Query of GET /api/projects/{id}/board. */
export const boardQuery = z
  .object({
    viewedBy: z.uuid({ message: 'Use the id of the person reading.' }),
    lanes: z.enum(SWIMLANES, { message: `Use one of: ${SWIMLANES.join(', ')}.` }).optional(),
    assignee: z.uuid({ message: 'Use the id of a person.' }).optional(),
    function: z.uuid({ message: 'Use the id of a function.' }).optional(),
  })
  .strict()
export type BoardQuery = z.infer<typeof boardQuery>

type Ref = { id: string; name: string }
export type Card = {
  id: string
  code: string
  title: string
  type: string
  status: string
  priority: string
  assignee: Ref | null
  function: { id: string; code: string; name: string } | null
  module: Ref | null
  parent: { id: string; code: string } | null
  subtasks: { done: number; total: number }
  blocker: string | null
  estimateHours: number | null
  storyPoint: number | null
  dueDate: string | null
  overdue: boolean
}
type Lane = { id: string | null; label: string | null; detail: string | null; collapsed: boolean; columns: { status: string; cards: Card[] }[] }

export type BoardResult =
  | { kind: 'not_found' }
  | { kind: 'refused'; message: string }
  | { kind: 'invalid'; errors: Record<string, string> }
  | { kind: 'ok'; data: Board & { lanesBy: (typeof SWIMLANES)[number]; filtered: boolean; shown: number; overdue: number; lanes: Lane[] } }

const parent = alias(tasks, 'parent')
const rank = (p: string) => PRIORITIES.indexOf(p as (typeof PRIORITIES)[number])

export async function loadBoardCards(db: Db, projectId: string, query: BoardQuery, { today = jakartaToday() } = {}): Promise<BoardResult> {
  const [project] = await db.select({ id: projects.id, code: projects.code, name: projects.name }).from(projects).where(eq(projects.id, projectId))
  if (!project) return { kind: 'not_found' }
  const person = await standing(db, projectId, query.viewedBy)
  if (!person) return { kind: 'refused', message: NO_PERSON }
  if (!seesProject(person)) return { kind: 'refused', message: `Only people on the project see the ${project.code} board.` }
  if (query.function) {
    const [fn] = await db.select({ id: functions.id }).from(functions).where(and(eq(functions.id, query.function), eq(functions.projectId, projectId)))
    if (!fn) return { kind: 'invalid', errors: { function: 'This function is not in the project.' } }
  }

  const where: SQL[] = [eq(tasks.projectId, projectId)]
  if (query.assignee) where.push(eq(tasks.assigneeId, query.assignee))
  if (query.function) where.push(eq(tasks.functionId, query.function))
  const rows = await db
    .select({
      id: tasks.id, code: tasks.code, title: tasks.title, type: tasks.type, status: tasks.status, priority: tasks.priority,
      assigneeId: tasks.assigneeId, assigneeName: users.name, blocker: tasks.blocker, estimateHours: tasks.estimateHours,
      storyPoint: tasks.storyPoint, dueDate: tasks.dueDate,
      functionId: functions.id, functionCode: functions.functionCode, functionName: functions.name,
      moduleId: modules.id, moduleName: modules.name, moduleOrder: modules.orderIndex,
      parentId: parent.id, parentCode: parent.code,
    })
    .from(tasks)
    .leftJoin(users, eq(users.id, tasks.assigneeId))
    .leftJoin(functions, eq(functions.id, tasks.functionId))
    .leftJoin(modules, eq(modules.id, functions.moduleId))
    .leftJoin(parent, eq(parent.id, tasks.parentTaskId))
    .where(and(...where))
    .orderBy(asc(tasks.code))
  const visible = rows.filter(r => !seeRefusal(person, { code: r.code, assigneeId: r.assigneeId }))

  const ids = visible.map(r => r.id)
  const subs = ids.length ? await db.select({ parentId: tasks.parentTaskId, status: tasks.status }).from(tasks).where(inArray(tasks.parentTaskId, ids)) : []
  const cards = visible
    .map((r): Card & { lane: Record<string, string | null>; moduleOrder: number | null } => {
      const mine = subs.filter(s => s.parentId === r.id)
      return {
        id: r.id, code: r.code, title: r.title, type: r.type, status: r.status, priority: r.priority,
        assignee: r.assigneeId ? { id: r.assigneeId, name: r.assigneeName ?? r.assigneeId } : null,
        function: r.functionId ? { id: r.functionId, code: r.functionCode!, name: r.functionName! } : null,
        module: r.moduleId ? { id: r.moduleId, name: r.moduleName! } : null,
        parent: r.parentId ? { id: r.parentId, code: r.parentCode! } : null,
        subtasks: { done: mine.filter(s => s.status === 'done').length, total: mine.length },
        blocker: r.blocker,
        estimateHours: r.estimateHours == null ? null : Number(r.estimateHours),
        storyPoint: r.storyPoint,
        dueDate: r.dueDate,
        overdue: r.status !== 'done' && r.dueDate !== null && r.dueDate < today,
        lane: { assignee: r.assigneeId, module: r.moduleId, priority: r.priority },
        moduleOrder: r.moduleOrder,
      }
    })
    .sort((a, b) => rank(a.priority) - rank(b.priority) || (a.dueDate ?? '9999').localeCompare(b.dueDate ?? '9999') || a.code.localeCompare(b.code))

  const board = await boardOf(db, { id: project.id, code: project.code })
  const shownColumns = board.columns.filter(c => !c.hidden)
  const preference = await preferenceOf(db, projectId, query.viewedBy)
  const by = query.lanes ?? preference.swimlane
  const folded = new Set(by === preference.swimlane ? preference.collapsed : [])
  let laneList: Omit<Lane, 'columns' | 'collapsed'>[]
  if (by === 'none') laneList = [{ id: null, label: null, detail: null }]
  else if (by === 'priority') laneList = PRIORITIES.filter(p => cards.some(c => c.priority === p)).map(p => ({ id: p, label: p, detail: null }))
  else if (by === 'assignee') {
    const people = new Map(cards.filter(c => c.assignee).map(c => [c.assignee!.id, c.assignee!.name]))
    laneList = [...people].sort((a, b) => a[1].localeCompare(b[1])).map(([id, name]) => ({ id, label: name, detail: null }))
    if (cards.some(c => !c.assignee)) laneList.push({ id: null, label: 'Unassigned', detail: null })
  } else {
    const mods = new Map(cards.filter(c => c.module).map(c => [c.module!.id, c]))
    laneList = [...mods.values()].sort((a, b) => (a.moduleOrder ?? 0) - (b.moduleOrder ?? 0)).map(c => ({ id: c.module!.id, label: c.module!.name, detail: `${project.code} · ${project.name}` }))
    if (cards.some(c => !c.module)) laneList.push({ id: null, label: 'No module', detail: 'Tasks not linked to a function' })
  }
  const show = ({ lane: _l, moduleOrder: _m, ...card }: (typeof cards)[number]): Card => card
  const lanes = laneList.map(lane => ({
    ...lane,
    collapsed: by !== 'none' && folded.has(lane.id ?? NO_LANE),
    columns: shownColumns.map(col => ({ status: col.status, cards: cards.filter(c => c.status === col.status && (by === 'none' || c.lane[by] === lane.id)).map(show) })),
  }))

  return {
    kind: 'ok',
    data: {
      ...board,
      lanesBy: by,
      filtered: Boolean(query.assignee || query.function),
      shown: cards.filter(c => shownColumns.some(col => col.status === c.status)).length,
      overdue: cards.filter(c => c.overdue).length,
      lanes,
    },
  }
}
