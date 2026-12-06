import { and, eq, inArray } from 'drizzle-orm'
import type { Db, Tx } from '../../db/client'
import { projectMembers, projects, users } from '../../db/schema'

// Who may see and change an issue: the roles of the PRD (Admin, PM, Member, Vendor, Viewer) with
// RBAC per project (src/lib/permissions.js canSee / canEdit, plus project membership).
//   - Admin: every issue, read and change.
//   - Viewer (global role, i.e. Management, or viewer on the project): reads, changes nothing. A
//     global viewer reads every project; a project viewer reads that project.
//   - Vendor (global role or vendor on the project): sees and changes only the issues assigned to them.
//   - PM and Member: the issues of the projects they are on, as its PIC or a member.
// Until sign-in exists the caller names the person: a body field on a change, `viewedBy` on a read.
// A session will supply the same id; these rules stay as they are.

type Role = (typeof users.$inferSelect)['globalRole']
type ProjectRole = NonNullable<(typeof projectMembers.$inferSelect)['projectRole']>

/** A person as they stand on one project. */
export type Standing = { id: string; name: string; globalRole: Role; projectRole: ProjectRole | null; onProject: boolean; pic?: boolean }

/** The issue fields the rules read. */
export type Guarded = { code: string; assigneeId: string | null }

/** How active people stand on a project, by id; people unknown or inactive are left out. */
export async function standings(db: Db | Tx, projectId: string, userIds: string[]): Promise<Map<string, Standing>> {
  const ids = [...new Set(userIds)]
  if (!ids.length) return new Map()
  const rows = await db
    .select({ id: users.id, name: users.name, globalRole: users.globalRole, projectRole: projectMembers.projectRole, picId: projects.picId })
    .from(users)
    .innerJoin(projects, eq(projects.id, projectId))
    .leftJoin(projectMembers, and(eq(projectMembers.userId, users.id), eq(projectMembers.projectId, projectId)))
    .where(and(inArray(users.id, ids), eq(users.isActive, true)))
  return new Map(rows.map(r => [r.id, { id: r.id, name: r.name, globalRole: r.globalRole, projectRole: r.projectRole, onProject: r.projectRole !== null || r.picId === r.id, pic: r.picId === r.id }]))
}

/** How one active person stands on a project, or null. */
export async function standing(db: Db | Tx, projectId: string, userId: string) {
  return (await standings(db, projectId, [userId])).get(userId) ?? null
}

const isVendor = (p: Standing) => p.globalRole === 'vendor' || p.projectRole === 'vendor'
const isViewer = (p: Standing) => p.globalRole === 'viewer' || p.projectRole === 'viewer'

/** Why the person may not see the issue, as a phrase ("a vendor sees only …"), or null when they may. */
export function unseenBecause(p: Standing, task: Guarded): string | null {
  if (p.globalRole === 'admin') return null
  if (isVendor(p)) return task.assigneeId === p.id ? null : 'a vendor sees only the issues assigned to them'
  if (p.globalRole === 'viewer' || p.onProject) return null
  return 'only people on the project see its issues'
}

/** Why the person may not see the issue, as the answer's message, or null when they may. */
export function seeRefusal(p: Standing, task: Guarded): string | null {
  const why = unseenBecause(p, task)
  return why && `${why.charAt(0).toUpperCase()}${why.slice(1)}; ${task.code} is not shared with ${p.name}.`
}

/** Why the person may not change the issue (its fields, status, checklist, comments, files and links), or null. */
export function editRefusal(p: Standing, task: Guarded): string | null {
  if (p.globalRole === 'admin') return null
  if (isViewer(p)) return `A viewer cannot change ${task.code}.`
  if (isVendor(p)) return task.assigneeId === p.id ? null : `A vendor changes only the issues assigned to them; ${task.code} is not.`
  return p.onProject ? null : `Only people on the project change ${task.code}.`
}

/** Whether the person may see the project's shared views (its board): on the project, an admin or Management. */
export const seesProject = (p: Standing) => p.globalRole === 'admin' || p.globalRole === 'viewer' || p.onProject

/** Whether the person manages the project (its board setup): an admin, its PIC or a PM on it. */
export const managesProject = (p: Standing) => p.globalRole === 'admin' || p.pic === true || p.projectRole === 'pm'

export const NO_PERSON = 'No active person with this id.'
