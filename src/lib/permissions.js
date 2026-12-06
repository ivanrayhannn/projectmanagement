// Roles and what each may do with an issue (PRD: Admin, PM, Member, Vendor, Viewer; a Vendor sees and
// changes only the items assigned to them; a Viewer reads and changes nothing).
//
// The prototype has one signed-in person. "View as" in the account menu previews the app with another
// role's permissions; the choice lives in this browser tab only. The backend will take the role from
// the session and refuse the same actions; the checks here keep the screens honest until then.
import { useSyncExternalStore } from 'react'
import { CURRENT_MEMBER_ID } from '../data/team.js'

export const ROLES = [
  { id: 'admin', label: 'Admin', text: 'Full access' },
  { id: 'pm', label: 'Project Manager', text: 'Full access to projects and issues' },
  { id: 'member', label: 'Member', text: 'Works on issues: edits, comments, logs work' },
  { id: 'vendor', label: 'Vendor', text: 'Sees and changes only issues assigned to them' },
  { id: 'viewer', label: 'Viewer', text: 'Reads everything, changes nothing' },
]

// The signed-in person's own role; "View as" starts here.
export const OWN_ROLE = 'pm'
export const roleById = Object.fromEntries(ROLES.map(r => [r.id, r]))

const KEY = 'dxhub-view-as'
const listeners = new Set()

function read() {
  try {
    const saved = sessionStorage.getItem(KEY)
    return roleById[saved] ? saved : OWN_ROLE
  } catch {
    return OWN_ROLE
  }
}

let current = typeof window === 'undefined' ? OWN_ROLE : read()

export const getRole = () => current

export function setRole(id) {
  if (!roleById[id] || id === current) return
  current = id
  try {
    if (id === OWN_ROLE) sessionStorage.removeItem(KEY)
    else sessionStorage.setItem(KEY, id)
  } catch {
    // Storage blocked: the preview lasts until the page reloads.
  }
  listeners.forEach(fn => fn())
}

const subscribe = fn => {
  listeners.add(fn)
  return () => listeners.delete(fn)
}

/** The role the app is shown with: { id, label, text }. */
export const useRole = () => roleById[useSyncExternalStore(subscribe, getRole, () => OWN_ROLE)]

/** Whether the role may open the issue at all. */
export function canSee(task, role = getRole()) {
  if (!task) return false
  return role !== 'vendor' || task.assignee === CURRENT_MEMBER_ID
}

/** Whether the role may change the issue: its fields, checklist, comments, files, links and work log. */
export function canEdit(task, role = getRole()) {
  return role !== 'viewer' && canSee(task, role)
}
