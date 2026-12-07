// Prototype actions: every create/update the UI can do, applied to the shared mock data set.
// Each action updates the store (src/store/db.js) and shows a short toast. No API calls.
import { getDb, updateDb, toast } from './db.js'
import { memberById, nextId } from '../data/lookup.js'
import { CURRENT_MEMBER_ID } from '../data/team.js'
import { TODAY, formatDate, workDays } from '../lib/dates.js'
import { lockOf } from '../lib/dailyProgress.js'
import { INHOUSE_COMPANY, manpowerId, parseSkills } from '../lib/resources.js'
import { deleteBlockers, isPlanItem } from '../lib/backlog.js'
import { LINK_INVERSE, LINK_TYPES } from '../data/tasks.js'
import { doneBlockedText, doneBlockers } from '../lib/doneRules.js'
import { criteriaEntries, historyEntries, stamp, withHistory } from '../lib/taskHistory.js'
import { acceptanceOf } from '../data/tasks.js'
import { canEdit, canSee, getRole, roleById } from '../lib/permissions.js'

const me = () => memberById[CURRENT_MEMBER_ID].name.split(' ')[0]
const patchById = (list, id, patch) => list.map(item => (item.id === id ? { ...item, ...(typeof patch === 'function' ? patch(item) : patch) } : item))

// Issue changes go through the role's permissions (lib/permissions), as the backend will. A refused
// change says so and leaves the data as it was.
const taskById = id => getDb().tasks.find(t => t.id === id)
function allowed(task, id) {
  if (canEdit(task)) return true
  toast(`As ${roleById[getRole()].label} you cannot change ${task?.id ?? id}`, 'warning')
  return false
}

// ---------- Projects ----------
// Unique id even when several records are created in the same millisecond.
let seq = 0
const uid = prefix => `${prefix}-${Date.now().toString(36)}${(seq++).toString(36)}`

export function createProject(data, { silent = false } = {}) {
  const db = getDb()
  const id = uid('prj')
  const project = {
    id,
    code: data.code || nextCode(db.projects),
    name: data.name,
    method: data.method || 'Agile',
    category: data.category || 'after-order',
    start: data.start || TODAY,
    status: 'on-track',
    plan: 0,
    actual: 0,
    tasks: 0,
    overdue: 0,
    pic: data.pic || memberById[CURRENT_MEMBER_ID].name,
    target: data.target || TODAY,
    note: data.note || 'New project. Baseline WBS not set yet.',
    scurve: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  }
  updateDb(db => ({ ...db, projects: [project, ...db.projects] }))
  if (!silent) toast(`Project ${project.code} created`)
  return project
}

function nextCode(projects) {
  return 'DX-' + String(projects.length + 1).padStart(2, '0')
}

export function updateProject(id, patch) {
  updateDb(db => ({ ...db, projects: patchById(db.projects, id, patch) }))
  toast('Project updated')
}

// ---------- Tasks ----------
export function createTask(data) {
  const db = getDb()
  const task = {
    id: nextId(db.tasks, 'TSK-'),
    title: data.title,
    status: data.status || 'open',
    assignee: data.assignee,
    target: data.target,
    ticketId: data.ticketId || undefined,
    estimate: Number(data.estimate) || 1,
    due: data.due || TODAY,
    priority: data.priority || 'Medium',
  }
  updateDb(db => ({
    ...db,
    tasks: [task, ...db.tasks],
    tickets: task.ticketId ? patchById(db.tickets, task.ticketId, { taskId: task.id }) : db.tickets,
    projects: task.target.type === 'project' ? patchById(db.projects, task.target.id, p => ({ tasks: p.tasks + 1 })) : db.projects,
  }))
  toast(`${task.id} created and assigned to ${memberById[task.assignee].name.split(' ')[0]}`)
  return task
}

/**
 * Update a task. Setting Done is refused, with the reason in a toast, while sub-tasks are open or an
 * Urgent bug linked to it is not fixed (lib/doneRules). Returns false when refused.
 */
export function updateTask(id, patch, message = 'Task updated') {
  const before = getDb().tasks.find(t => t.id === id)
  if (!allowed(before, id)) return false
  if (patch.status === 'done' && before.status !== 'done') {
    const blockers = doneBlockers(before, getDb().tasks)
    if (blockers.length) {
      const reason = doneBlockedText(blockers)
      // The refusal is part of the record too: who tried, and why it was stopped.
      updateDb(db => ({ ...db, tasks: patchById(db.tasks, id, t => withHistory(t, [{ at: stamp(), by: CURRENT_MEMBER_ID, kind: 'refused', text: `Done refused: ${reason}` }])) }))
      toast(`${id} cannot be Done yet: ${reason}`, 'warning')
      return false
    }
  }
  let next = { ...before, ...patch }
  if (next.status !== 'pending') next.blocker = undefined
  next = withHistory(next, historyEntries(before, next, CURRENT_MEMBER_ID))
  updateDb(db => ({
    ...db,
    tasks: db.tasks.map(t => (t.id === id ? next : t)),
    // Finishing a task resolves the Freshdesk ticket it came from.
    tickets: next.status === 'done' && before.status !== 'done' && next.ticketId
      ? patchById(db.tickets, next.ticketId, t => (t.status === 'closed' ? {} : { status: 'resolved' }))
      : db.tickets,
  }))
  const resolved = next.status === 'done' && before.status !== 'done' && next.ticketId
  toast(resolved ? `${message} · ticket ${next.ticketId} marked resolved` : message)
  return true
}

/**
 * Replace the acceptance criteria checklist of an issue ([{ id, text, done }]). Ticking is silent
 * (the checklist shows it); adding and removing pass a `message` for the toast.
 */
export function setAcceptance(taskId, acceptance, message) {
  if (!allowed(taskById(taskId), taskId)) return false
  updateDb(db => ({
    ...db,
    tasks: db.tasks.map(t => (t.id === taskId ? withHistory({ ...t, acceptance }, criteriaEntries(acceptanceOf(t), acceptance, CURRENT_MEMBER_ID)) : t)),
  }))
  if (message) toast(message)
}

export const newAcceptanceId = () => uid('ac')

/** A comment on an issue by the signed-in member, stamped with today's date and the current time. */
export function addComment(taskId, text) {
  if (!allowed(taskById(taskId), taskId)) return null
  const comment = { id: uid('cm'), by: CURRENT_MEMBER_ID, at: stamp(), text }
  const entry = { at: comment.at, by: CURRENT_MEMBER_ID, kind: 'comment', text: 'Commented' }
  updateDb(db => ({ ...db, tasks: patchById(db.tasks, taskId, t => withHistory({ comments: [...(t.comments ?? []), comment], history: t.history }, [entry])) }))
  toast('Comment added')
  return comment
}

/** File metadata attached to an issue ({ name, kind, size }); the uploader and date are stamped here. */
export function addAttachment(taskId, file) {
  if (!allowed(taskById(taskId), taskId)) return null
  const attachment = { id: uid('att'), by: CURRENT_MEMBER_ID, at: TODAY, ...file }
  const entry = { at: stamp(), by: CURRENT_MEMBER_ID, kind: 'attachment', text: `Attached ${file.name}` }
  updateDb(db => ({ ...db, tasks: patchById(db.tasks, taskId, t => withHistory({ attachments: [...(t.attachments ?? []), attachment], history: t.history }, [entry])) }))
  toast(`${file.name} attached`)
  return attachment
}

/** Remove an attachment, found by id (or by name for the sample files that have none). */
export function removeAttachment(taskId, key) {
  const task = getDb().tasks.find(t => t.id === taskId)
  if (!allowed(task, taskId)) return
  const name = (task.attachments ?? []).find(a => (a.id ?? a.name) === key)?.name ?? key
  const entry = { at: stamp(), by: CURRENT_MEMBER_ID, kind: 'attachment', text: `Removed ${name}` }
  updateDb(db => ({
    ...db,
    tasks: patchById(db.tasks, taskId, t => withHistory({ attachments: (t.attachments ?? []).filter(a => (a.id ?? a.name) !== key), history: t.history }, [entry])),
  }))
  toast(`${name} removed`)
}

/**
 * Link two issues. The link is written on both, the other side with the inverse kind, so each panel
 * shows it. Refused for the issue itself and for a pair that is already linked. Returns true when linked.
 */
export function linkIssues(fromId, type, toId) {
  const tasks = getDb().tasks
  const from = tasks.find(t => t.id === fromId)
  const to = tasks.find(t => t.id === toId)
  if (!from || !to || fromId === toId) return false
  if (!allowed(from, fromId)) return false
  // Linking reveals the other issue's title on this one, so it must be visible to the role too.
  if (!canSee(to)) {
    toast(`${toId} is not shared with your role`, 'warning')
    return false
  }
  if ((from.links ?? []).some(l => l.id === toId)) {
    toast(`${fromId} and ${toId} are already linked`, 'warning')
    return false
  }
  const back = LINK_INVERSE[type]
  const at = stamp()
  const note = (kind, id) => [{ at, by: CURRENT_MEMBER_ID, kind: 'link', text: `Linked: ${LINK_TYPES[kind].toLowerCase()} ${id}` }]
  updateDb(db => ({
    ...db,
    tasks: db.tasks.map(t => {
      if (t.id === fromId) return withHistory({ ...t, links: [...(t.links ?? []), { type, id: toId }] }, note(type, toId))
      if (t.id === toId) return withHistory({ ...t, links: [...(t.links ?? []), { type: back, id: fromId }] }, note(back, fromId))
      return t
    }),
  }))
  toast(`${fromId} ${LINK_TYPES[type].toLowerCase()} ${toId}`)
  return true
}

/** Remove the link between two issues, from both sides. */
export function unlinkIssues(fromId, toId) {
  if (!allowed(taskById(fromId), fromId)) return
  const at = stamp()
  const note = id => [{ at, by: CURRENT_MEMBER_ID, kind: 'link', text: `Link to ${id} removed` }]
  updateDb(db => ({
    ...db,
    tasks: db.tasks.map(t => {
      if (t.id === fromId) return withHistory({ ...t, links: (t.links ?? []).filter(l => l.id !== toId) }, note(toId))
      if (t.id === toId) return withHistory({ ...t, links: (t.links ?? []).filter(l => l.id !== fromId) }, note(fromId))
      return t
    }),
  }))
  toast(`Link between ${fromId} and ${toId} removed`)
}

// ---------- Kanban board ----------
// Board columns belong to the board owner: Admin and Project Manager may change them.
export const canManageBoard = (role = getRole()) => role === 'admin' || role === 'pm'

/** Save the column setup ([{ status, label, wip, hidden }], in board order). Returns false when refused. */
export function saveBoardColumns(columns) {
  if (!canManageBoard()) {
    toast(`As ${roleById[getRole()].label} you cannot change the board columns`, 'warning')
    return false
  }
  const clean = columns.map(c => ({ status: c.status, label: c.label.trim(), wip: c.wip === '' || c.wip == null ? null : Number(c.wip), hidden: Boolean(c.hidden) }))
  updateDb(db => ({ ...db, boardColumns: clean }))
  toast('Board columns saved')
  return true
}

// ---------- Tickets ----------
export function updateTicket(id, patch, message = 'Ticket updated') {
  updateDb(db => ({ ...db, tickets: patchById(db.tickets, id, patch) }))
  toast(message)
}

/** Import parsed CSV rows. Tickets whose id already exists are skipped as duplicates. */
export function importTickets(rows, fileName) {
  const existing = new Set(getDb().tickets.map(t => t.id))
  const fresh = []
  let duplicates = 0
  for (const row of rows) {
    if (!row.id || existing.has(row.id)) {
      duplicates += 1
      continue
    }
    existing.add(row.id)
    fresh.push({ ...row, link: null })
  }
  const batch = { file: fileName, at: TODAY, by: CURRENT_MEMBER_ID, rows: rows.length, imported: fresh.length, duplicates }
  updateDb(db => ({ ...db, tickets: [...fresh, ...db.tickets], importBatches: [batch, ...db.importBatches] }))
  toast(`${fresh.length} tickets imported${duplicates ? ` · ${duplicates} duplicates skipped` : ''}`, fresh.length ? 'positive' : 'warning')
  return batch
}

/** An order-confirmed ticket starts (or converts) the project behind it. */
export function confirmTicketOrder(ticketId) {
  const ticket = getDb().tickets.find(t => t.id === ticketId)
  if (ticket.link?.type === 'presales') {
    const project = confirmPresalesOrder(ticket.link.id, { silent: true })
    updateDb(db => ({ ...db, tickets: patchById(db.tickets, ticketId, { orderConfirmed: true, status: 'resolved', link: { type: 'project', id: project.id } }) }))
    toast(`Order confirmed · ${project.code} is now DX After Order`)
    return
  }
  let link = ticket.link
  if (!link || link.type !== 'project') {
    const project = createProject({ name: ticket.subject.replace(/^Order confirmed\s*[—-]\s*/i, ''), category: 'after-order' }, { silent: true })
    link = { type: 'project', id: project.id }
  } else {
    updateDb(db => ({ ...db, projects: patchById(db.projects, link.id, { category: 'after-order' }) }))
  }
  updateDb(db => ({ ...db, tickets: patchById(db.tickets, ticketId, { orderConfirmed: true, status: 'resolved', link }) }))
  toast('Order confirmed · project is now DX After Order')
}

// ---------- Presales ----------
export function createPresales(data) {
  const db = getDb()
  const item = {
    id: nextId(db.presales, 'PS-'),
    title: data.title,
    client: data.client,
    stage: data.stage || 'discovery',
    mandays: Number(data.mandays) || 0,
    value: data.value || '—',
    owner: data.owner || CURRENT_MEMBER_ID,
    updated: TODAY,
  }
  updateDb(db => ({ ...db, presales: [item, ...db.presales] }))
  toast(`${item.id} added to Discovery`)
  return item
}

export function movePresales(id, stage, label) {
  updateDb(db => ({ ...db, presales: patchById(db.presales, id, { stage, updated: TODAY }) }))
  toast(`${id} moved to ${label}`)
}

/** Start work before the PO: the opportunity runs as a DX Before Order project. */
export function startBeforeOrder(id) {
  const item = getDb().presales.find(p => p.id === id)
  const project = createProject({ name: item.title, category: 'before-order', note: `Started before the PO from presales ${item.id}.` }, { silent: true })
  updateDb(db => ({ ...db, presales: patchById(db.presales, id, { projectId: project.id, updated: TODAY }) }))
  toast(`${project.code} running as DX Before Order`)
}

export function confirmPresalesOrder(id, { silent = false } = {}) {
  const item = getDb().presales.find(p => p.id === id)
  let project
  if (item.projectId) {
    updateDb(db => ({ ...db, projects: patchById(db.projects, item.projectId, { category: 'after-order' }) }))
    project = getDb().projects.find(p => p.id === item.projectId)
  } else {
    project = createProject({ name: item.title, category: 'after-order', note: `Order confirmed from presales ${item.id}.` }, { silent: true })
  }
  updateDb(db => ({ ...db, presales: patchById(db.presales, id, { stage: 'order-confirmed', projectId: project.id, updated: TODAY }) }))
  if (!silent) toast(`Order confirmed · ${project.code} is now DX After Order`)
  return project
}

// ---------- Change requests ----------
export function createChangeRequest(data) {
  const db = getDb()
  const cr = {
    id: nextId(db.changeRequests, 'CR-'),
    title: data.title,
    projectId: data.projectId,
    status: 'draft',
    impact: Number(data.impact) || 0,
    billable: data.billable === 'yes',
    requestedBy: data.requestedBy,
    date: TODAY,
    reason: data.reason,
    history: [{ date: TODAY, step: `Drafted by ${me()}` }],
  }
  updateDb(db => ({ ...db, changeRequests: [cr, ...db.changeRequests] }))
  toast(`${cr.id} saved as draft`)
  return cr
}

const CR_STEP = {
  review: 'Submitted for approval',
  approved: 'Approved',
  rejected: 'Rejected',
  delivered: 'Marked delivered',
  draft: 'Returned to draft',
}

export function advanceChangeRequest(id, status, note) {
  const step = `${CR_STEP[status]} by ${me()}${note ? `: ${note}` : ''}`
  updateDb(db => ({ ...db, changeRequests: patchById(db.changeRequests, id, cr => ({ status, history: [...cr.history, { date: TODAY, step }] })) }))
  toast(`${id} · ${CR_STEP[status].toLowerCase()}`, status === 'rejected' ? 'warning' : 'positive')
}

// ---------- Work history ----------
export function logWork(data) {
  const db = getDb()
  if (data.taskId && !allowed(db.tasks.find(t => t.id === data.taskId), data.taskId)) return null
  const entry = {
    id: nextId(db.worklogs, 'WL-', 4),
    date: data.date || TODAY,
    member: data.member || CURRENT_MEMBER_ID,
    taskId: data.taskId,
    hours: Number(data.hours),
    activity: data.activity,
    status: 'logged',
  }
  const note = { at: stamp(), by: CURRENT_MEMBER_ID, kind: 'work', text: `Logged ${entry.hours} h for ${memberById[entry.member]?.name ?? entry.member}: ${entry.activity}` }
  updateDb(db => ({ ...db, worklogs: [entry, ...db.worklogs], tasks: patchById(db.tasks, entry.taskId, t => withHistory({ history: t.history }, [note])) }))
  toast(`${entry.hours} h logged on ${entry.taskId}`)
  return entry
}

// Quantity a work entry charges to an MA: hours for hour-based contracts, one visit for visit-based ones.
function chargeFor(ma, hours) {
  return ma.basis === 'visits' ? (hours > 0 ? 1 : 0) : hours
}

// Apply the change in charged quantity to the MA behind the entry's task (usage + monthly report).
function chargeAgreement(db, entry, nextHours) {
  const task = db.tasks.find(t => t.id === entry.taskId)
  if (!task || task.target.type !== 'ma') return db
  const ma = db.agreements.find(a => a.id === task.target.id)
  const already = entry.status === 'logged' ? 0 : entry.charged ?? chargeFor(ma, entry.hours)
  const qty = chargeFor(ma, nextHours)
  const diff = qty - already
  const hasReportLine = db.reportEntries.some(r => r.worklogId === entry.id)
  const reportEntries = hasReportLine
    ? db.reportEntries.map(r => (r.worklogId === entry.id ? { ...r, qty } : r))
    : diff !== 0
      ? [...db.reportEntries, { date: entry.date, maId: ma.id, member: entry.member, qty: diff, activity: entry.activity, worklogId: entry.id }]
      : db.reportEntries
  return {
    ...db,
    agreements: patchById(db.agreements, ma.id, a => ({ used: Math.max(0, a.used + diff) })),
    reportEntries,
    worklogs: patchById(db.worklogs, entry.id, { charged: qty }),
  }
}

export function reviewWorklogs(ids) {
  updateDb(db => {
    let next = db
    for (const id of ids) {
      const entry = next.worklogs.find(w => w.id === id)
      if (!entry || entry.status !== 'logged') continue
      next = chargeAgreement(next, entry, entry.hours)
      next = { ...next, worklogs: patchById(next.worklogs, id, { status: 'reviewed' }) }
    }
    return next
  })
  toast(ids.length === 1 ? `${ids[0]} reviewed` : `${ids.length} entries reviewed`)
}

export function adjustWorklog(id, hours, reason) {
  updateDb(db => {
    const entry = db.worklogs.find(w => w.id === id)
    const charged = chargeAgreement(db, entry, Number(hours))
    const note = `${reason} (was ${entry.hours} h)`
    return { ...charged, worklogs: patchById(charged.worklogs, id, { status: 'adjusted', hours: Number(hours), note }) }
  })
  toast(`${id} adjusted to ${hours} h`)
}

// ---------- Maintenance agreements ----------
export function createAgreement(data) {
  const db = getDb()
  const year = (data.start || TODAY).slice(0, 4)
  const ma = {
    id: nextId(db.agreements.filter(a => a.id.startsWith(`MA-${year}-`)), `MA-${year}-`, 2),
    name: data.name,
    client: data.client,
    party: data.party,
    basis: data.basis,
    start: data.start,
    end: data.end,
    quota: Number(data.quota) || 0,
    used: 0,
    pic: data.pic,
    scope: data.scope || '—',
  }
  updateDb(db => ({ ...db, agreements: [ma, ...db.agreements] }))
  toast(`${ma.id} created`)
  return ma
}

// ---------- Notifications ----------
export function markNotificationRead(id) {
  updateDb(db => ({ ...db, notifications: patchById(db.notifications, id, { read: true }) }))
}

export function markAllNotificationsRead() {
  updateDb(db => ({ ...db, notifications: db.notifications.map(n => ({ ...n, read: true })) }))
}

// ---------- Change request workbook (Excel template upload) ----------
/**
 * Save an uploaded CR workbook. targetId: existing CR to update, or null to create a new CR.
 * values: CR fields confirmed in the upload form; parsed: { flows, steps, fileName }.
 */
export function saveCrWorkbook(targetId, values, parsed) {
  const db = getDb()
  const details = {
    objective: values.objective || '',
    scope: values.scope || '',
    outOfScope: values.outOfScope || '',
    systems: values.systems || '',
    goLive: values.goLive || '',
    risks: values.risks || '',
  }
  const fields = {
    title: values.title,
    projectId: values.projectId,
    requestedBy: values.requestedBy,
    impact: Number(values.impact) || 0,
    billable: values.billable === 'yes',
    reason: values.reason,
    details,
    // Keep a flow the file does not carry (e.g. a revision with only the After sheet filled).
    flows: { before: parsed.flows.before ?? null, after: parsed.flows.after ?? null },
    steps: parsed.steps,
    workbook: { file: parsed.fileName, at: TODAY, by: CURRENT_MEMBER_ID },
  }
  const step = `Process change uploaded by ${me()} (${parsed.fileName})`
  if (targetId) {
    updateDb(db => ({
      ...db,
      changeRequests: patchById(db.changeRequests, targetId, cr => ({
        ...fields,
        flows: { before: fields.flows.before ?? cr.flows?.before ?? null, after: fields.flows.after ?? cr.flows?.after ?? null },
        steps: fields.steps.length ? fields.steps : cr.steps ?? [],
        history: [...cr.history, { date: TODAY, step }],
      })),
    }))
    toast(`${targetId} updated from ${parsed.fileName}`)
    return getDb().changeRequests.find(cr => cr.id === targetId)
  }
  const cr = {
    id: nextId(db.changeRequests, 'CR-'),
    status: 'draft',
    date: values.date || TODAY,
    ...fields,
    history: [{ date: TODAY, step: `Drafted by ${me()} from ${parsed.fileName}` }],
  }
  updateDb(db => ({ ...db, changeRequests: [cr, ...db.changeRequests] }))
  toast(`${cr.id} created from ${parsed.fileName}`)
  return cr
}

// ---------- Master data: departments and stakeholders ----------
export function saveDepartment(id, data) {
  const db = getDb()
  if (id) {
    updateDb(db => ({ ...db, departments: patchById(db.departments, id, data) }))
    toast(`${data.name} updated`)
    return id
  }
  const department = { id: uid('dep'), head: '', ...data }
  updateDb(db => ({ ...db, departments: [...db.departments, department] }))
  toast(`Department ${department.name} added`)
  return department.id
}

export function deleteDepartment(id) {
  const db = getDb()
  const members = db.stakeholders.filter(s => s.departmentId === id).length
  const meetings = db.meetings.filter(m => m.departmentIds.includes(id)).length
  if (members || meetings) {
    const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`
    toast(`Cannot delete: ${plural(members, 'stakeholder')} and ${plural(meetings, 'meeting')} use this department. Move them first.`, 'warning')
    return false
  }
  updateDb(db => ({ ...db, departments: db.departments.filter(d => d.id !== id) }))
  toast('Department deleted', 'info')
  return true
}

export function saveStakeholder(id, data) {
  if (id) {
    const before = getDb().stakeholders.find(s => s.id === id)
    updateDb(db => ({
      ...db,
      stakeholders: patchById(db.stakeholders, id, data),
      // A head who moves to another department is no longer head of the old one.
      departments: before.departmentId !== data.departmentId ? db.departments.map(d => (d.head === id ? { ...d, head: '' } : d)) : db.departments,
    }))
    toast(`${data.name} updated`)
    return id
  }
  const stakeholder = { id: uid('sh'), ...data }
  updateDb(db => ({ ...db, stakeholders: [...db.stakeholders, stakeholder] }))
  toast(`${stakeholder.name} added to ${getDb().departments.find(d => d.id === data.departmentId)?.name ?? 'department'}`)
  return stakeholder.id
}

export function deleteStakeholder(id) {
  const db = getDb()
  const used = db.meetings.filter(m => m.stakeholderIds.includes(id)).length
  if (used) {
    toast(`Cannot delete: invited to ${used} meeting${used > 1 ? 's' : ''}`, 'warning')
    return false
  }
  updateDb(db => ({
    ...db,
    stakeholders: db.stakeholders.filter(s => s.id !== id),
    departments: db.departments.map(d => (d.head === id ? { ...d, head: '' } : d)),
  }))
  toast('Stakeholder deleted', 'info')
  return true
}

// ---------- Meetings and meeting notes ----------
export function saveMeeting(id, data) {
  const db = getDb()
  if (id) {
    updateDb(db => ({ ...db, meetings: patchById(db.meetings, id, data) }))
    toast(`${id} updated`)
    return id
  }
  const meeting = { id: nextId(db.meetings, 'MTG-'), status: 'scheduled', notes: null, organizer: CURRENT_MEMBER_ID, ...data }
  updateDb(db => ({ ...db, meetings: [meeting, ...db.meetings] }))
  toast(`${meeting.id} scheduled · ${data.stakeholderIds.length + data.teamIds.length} invited`)
  return meeting.id
}

export function cancelMeeting(id, cancelled = true) {
  updateDb(db => ({ ...db, meetings: patchById(db.meetings, id, { status: cancelled ? 'cancelled' : 'scheduled' }) }))
  toast(cancelled ? `${id} cancelled` : `${id} restored`, 'info')
}

export function saveMeetingNotes(id, notes, final) {
  updateDb(db => ({
    ...db,
    meetings: patchById(db.meetings, id, { notes: { ...notes, status: final ? 'final' : 'draft', updated: TODAY, by: CURRENT_MEMBER_ID } }),
  }))
  toast(final ? `Meeting notes for ${id} finalised` : `Meeting notes for ${id} saved as draft`)
}

export function updateActionItem(meetingId, actionId, patch) {
  updateDb(db => ({
    ...db,
    meetings: patchById(db.meetings, meetingId, m => ({
      notes: { ...m.notes, actions: m.notes.actions.map(a => (a.id === actionId ? { ...a, ...patch } : a)) },
    })),
  }))
}

// ---------- Function List ----------
/** Save edited fields of one function (already validated by lib/functionRules.js). */
export function updateFunction(id, patch) {
  updateDb(db => ({ ...db, functions: patchById(db.functions, id, patch) }))
  toast(`${patch.code ?? id} saved`)
}

/** Bulk edit: patches is [{ id, patch }], applied in one store update so the tree re-rolls once. */
export function bulkUpdateFunctions(patches) {
  const byId = new Map(patches.map(p => [p.id, p.patch]))
  updateDb(db => ({ ...db, functions: db.functions.map(f => (byId.has(f.id) ? { ...f, ...byId.get(f.id) } : f)) }))
  toast(`${patches.length} ${patches.length === 1 ? 'function' : 'functions'} updated`)
}

/**
 * Apply an import summary (lib/functionImport.js) to one project: creates the new modules,
 * adds new functions and updates changed ones. Rows with errors and unchanged rows are skipped.
 */
export function importFunctions(projectId, summary) {
  const rows = summary.rows.filter(r => r.action === 'new' || r.action === 'update')
  updateDb(db => {
    let modules = db.modules
    const moduleId = name => {
      const found = modules.find(m => m.projectId === projectId && m.name.toLowerCase() === name.toLowerCase())
      if (found) return found.id
      const order = Math.max(0, ...modules.filter(m => m.projectId === projectId).map(m => m.order)) + 1
      const created = { id: uid('mod'), projectId, name, description: '', order }
      modules = [...modules, created]
      return created.id
    }
    // Ids first, so a sub-function can point at a parent that is new in the same file.
    const ids = new Map(db.functions.filter(f => f.projectId === projectId).map(f => [f.code.toUpperCase(), f.id]))
    rows.forEach(r => { if (r.action === 'new') ids.set(r.code, uid('fn')) })
    const toFunction = r => {
      const { moduleName, parentCode, ...fn } = r.fn
      return { ...fn, id: ids.get(r.code), moduleId: moduleId(moduleName), parentId: parentCode ? ids.get(parentCode) ?? null : null }
    }
    const updates = new Map(rows.filter(r => r.action === 'update').map(r => [ids.get(r.code), toFunction(r)]))
    const added = rows.filter(r => r.action === 'new').map(toFunction)
    return { ...db, modules, functions: [...db.functions.map(f => updates.get(f.id) ?? f), ...added] }
  })
  const n = { new: rows.filter(r => r.action === 'new').length, update: rows.filter(r => r.action === 'update').length }
  toast(`Imported ${n.new} new and ${n.update} updated ${n.new + n.update === 1 ? 'function' : 'functions'}`)
  return n
}

// ---------- Daily Progress ----------
/** Who may log daily progress and record document results: everyone but a viewer. */
export const canLogProgress = (role = getRole()) => role !== 'viewer'

/**
 * Save a daily entry: a new one, or a change to one still open (H+1). The caller has checked it
 * with entryErrors. Returns the entry, or null when refused.
 */
export function saveDailyEntry(data) {
  if (!canLogProgress()) {
    toast(`As ${roleById[getRole()].label} you cannot log progress`, 'warning')
    return null
  }
  const db = getDb()
  const current = data.id ? db.dailyEntries.find(e => e.id === data.id) : null
  if (current && lockOf(current, TODAY) !== 'open') {
    toast(`${current.id} is locked; ask the PM to change it`, 'warning')
    return null
  }
  const fields = {
    date: data.date,
    member: data.member,
    taskId: data.taskId,
    hours: Number(data.hours),
    progress: Number(data.progress),
    activity: data.activity.trim(),
    blocker: data.blocker?.trim() || null,
  }
  const entry = current
    ? { ...current, ...fields }
    : { id: nextId(db.dailyEntries, 'DP-', 3), projectId: data.projectId, change: null, ...fields }
  updateDb(db => ({ ...db, dailyEntries: current ? patchById(db.dailyEntries, entry.id, fields) : [...db.dailyEntries, entry] }))
  toast(current ? `${entry.id} updated` : `${entry.hours} h logged on ${entry.taskId}`)
  return entry
}

/** Ask a PM to change a locked entry: { hours, progress, activity, reason }. The entry waits as pending. */
export function requestEntryChange(id, data) {
  const entry = getDb().dailyEntries.find(e => e.id === id)
  if (!canLogProgress() || entry?.member !== CURRENT_MEMBER_ID) {
    toast('Only the person who logged an entry can ask to change it', 'warning')
    return false
  }
  if (lockOf(entry, TODAY) !== 'locked') {
    toast(lockOf(entry, TODAY) === 'open' ? `${id} is still open; edit it directly` : `A change to ${id} is already waiting`, 'warning')
    return false
  }
  const change = {
    hours: Number(data.hours),
    progress: Number(data.progress),
    activity: data.activity.trim(),
    reason: data.reason.trim(),
    requestedAt: TODAY,
    requestedBy: CURRENT_MEMBER_ID,
  }
  updateDb(db => ({ ...db, dailyEntries: patchById(db.dailyEntries, id, { change }) }))
  toast(`Change to ${id} sent to the PM for approval`)
  return true
}

/** Take back a change request that is still waiting. */
export function withdrawEntryChange(id) {
  const entry = getDb().dailyEntries.find(e => e.id === id)
  if (!entry?.change || entry.member !== CURRENT_MEMBER_ID) return false
  updateDb(db => ({ ...db, dailyEntries: patchById(db.dailyEntries, id, { change: null }) }))
  toast(`Change request for ${id} withdrawn`)
  return true
}

/** Ask a PM to change a locked result of a document function: { step, to ('' = not done), reason }. */
export function requestResultChange(planId, no, data) {
  if (!canLogProgress()) {
    toast(`As ${roleById[getRole()].label} you cannot ask for changes`, 'warning')
    return false
  }
  const fn = getDb().docPlans.find(p => p.id === planId)?.functions.find(f => f.no === no)
  if (!fn || fn.change) {
    toast('A change for this function is already waiting for the PM', 'warning')
    return false
  }
  const change = { step: data.step, from: fn.result[data.step], to: data.to || null, reason: data.reason.trim(), requestedAt: TODAY, requestedBy: CURRENT_MEMBER_ID }
  updateDb(db => ({
    ...db,
    docPlans: db.docPlans.map(p => (p.id === planId ? { ...p, functions: p.functions.map(f => (f.no === no ? { ...f, change } : f)) } : p)),
  }))
  toast(`Change to ${fn.name} sent to the PM for approval`)
  return true
}

/** Take back a waiting change request of a document function. */
export function withdrawResultChange(planId, no) {
  updateDb(db => ({
    ...db,
    docPlans: db.docPlans.map(p => (p.id === planId ? { ...p, functions: p.functions.map(f => (f.no === no ? { ...f, change: null } : f)) } : p)),
  }))
  toast('Change request withdrawn')
}

/** Who decides on changes to locked progress: a PM or an admin. */
export const canApproveProgress = (role = getRole()) => role === 'admin' || role === 'pm'

// A decision is refused for a viewer or member, and for a PM deciding on their own request.
function mayDecide(requestedBy) {
  if (!canApproveProgress()) {
    toast(`As ${roleById[getRole()].label} you cannot approve changes`, 'warning')
    return false
  }
  if (requestedBy === CURRENT_MEMBER_ID && getRole() !== 'admin') {
    toast('You asked for this change; another PM or an admin decides on it', 'warning')
    return false
  }
  return true
}

/**
 * Approve or reject the change waiting on a daily entry. Approving writes the new values; either way
 * the request and the decision stay in the entry's history.
 */
export function decideEntryChange(id, decision, note = '') {
  const entry = getDb().dailyEntries.find(e => e.id === id)
  if (!entry?.change || !mayDecide(entry.change.requestedBy)) return false
  const record = { at: TODAY, by: CURRENT_MEMBER_ID, decision, note: note.trim(), change: entry.change, was: { hours: entry.hours, progress: entry.progress, activity: entry.activity } }
  const values = decision === 'approved' ? { hours: entry.change.hours, progress: entry.change.progress, activity: entry.change.activity ?? entry.activity } : {}
  updateDb(db => ({ ...db, dailyEntries: patchById(db.dailyEntries, id, e => ({ ...values, change: null, history: [...(e.history ?? []), record] })) }))
  toast(`Change to ${id} ${decision}`, decision === 'approved' ? 'positive' : 'warning')
  return true
}

/** Approve or reject the change waiting on a UR/DR function's result. */
export function decideResultChange(planId, no, decision, note = '') {
  const fn = getDb().docPlans.find(p => p.id === planId)?.functions.find(f => f.no === no)
  if (!fn?.change || !mayDecide(fn.change.requestedBy)) return false
  const record = { at: TODAY, by: CURRENT_MEMBER_ID, decision, note: note.trim(), change: fn.change }
  updateDb(db => ({
    ...db,
    docPlans: db.docPlans.map(p => (p.id !== planId ? p : {
      ...p,
      functions: p.functions.map(f => (f.no !== no ? f : {
        ...f,
        result: decision === 'approved' ? { ...f.result, [f.change.step]: f.change.to } : f.result,
        change: null,
        history: [...(f.history ?? []), record],
      })),
    })),
  }))
  toast(`Change to ${fn.name} ${decision}`, decision === 'approved' ? 'positive' : 'warning')
  return true
}

/** Record the result dates of one function of a document plan ({ start, finish, isReview, userReview }). */
export function recordDocResult(planId, no, result) {
  if (!canLogProgress()) {
    toast(`As ${roleById[getRole()].label} you cannot record progress`, 'warning')
    return false
  }
  updateDb(db => ({
    ...db,
    docPlans: db.docPlans.map(p => (p.id === planId ? { ...p, functions: p.functions.map(f => (f.no === no ? { ...f, result: { ...f.result, ...result } } : f)) } : p)),
  }))
  const fn = getDb().docPlans.find(p => p.id === planId)?.functions.find(f => f.no === no)
  toast(`Progress recorded for ${fn?.name ?? 'the function'}`)
  return true
}

// ---------- Master Schedule: phase names ----------
/** Who may plan a project's schedule and name its phases: a PM or an admin. */
export const canPlanSchedule = (role = getRole()) => role === 'admin' || role === 'pm'

/** Save a project's phase names ({ [phase]: label }); a standard name is not stored. Returns false when refused. */
export function savePhaseNames(projectId, draft) {
  if (!canPlanSchedule()) {
    toast(`As ${roleById[getRole()].label} you cannot rename the phases`, 'warning')
    return false
  }
  const renamed = Object.entries(draft).map(([phase, label]) => ({ projectId, phase, label: label.trim() })).filter(n => n.label !== n.phase)
  updateDb(db => ({ ...db, phaseNames: [...(db.phaseNames ?? []).filter(n => n.projectId !== projectId), ...renamed] }))
  toast('Phase names saved')
  return true
}

// ---------- Master Schedule: baseline revisions (PRD business rule 3) ----------
const fullName = () => memberById[CURRENT_MEMBER_ID].name

/**
 * Ask for a new baseline. changes: [{ itemId, name, from: { start, end }, to: { start, end } }].
 * The revision waits as Pending; the current baseline stays until a PM approves it.
 */
export function requestRebaseline(projectId, reason, changes) {
  const db = getDb()
  const revisions = db.scheduleRevisions.filter(r => r.projectId === projectId)
  if (revisions.some(r => r.status === 'Pending')) {
    toast('A baseline change request is already waiting for approval', 'warning')
    return null
  }
  const version = Math.max(0, ...revisions.map(r => r.version)) + 1
  const revision = {
    id: uid('rev'),
    projectId,
    version,
    reason,
    requestedBy: fullName(),
    requestedAt: TODAY,
    status: 'Pending',
    approvedBy: null,
    approvedAt: null,
    decisionNote: '',
    changes,
  }
  updateDb(db => ({ ...db, scheduleRevisions: [...db.scheduleRevisions, revision] }))
  toast(`Baseline v${version} sent for PM approval`)
  return revision
}

/** Approve (the changes become the baseline, numbered with the revision) or reject a pending revision. */
export function decideRebaseline(revisionId, status, note = '') {
  const revision = getDb().scheduleRevisions.find(r => r.id === revisionId)
  if (!revision || revision.status !== 'Pending') return
  const decided = { status, approvedBy: fullName(), approvedAt: TODAY, decisionNote: note }
  updateDb(db => {
    const scheduleRevisions = patchById(db.scheduleRevisions, revisionId, decided)
    if (status !== 'Approved') return { ...db, scheduleRevisions }
    const to = new Map(revision.changes.map(c => [c.itemId, c.to]))
    const scheduleItems = db.scheduleItems.map(item => {
      if (item.projectId !== revision.projectId) return item
      const next = to.get(item.id)
      if (!next) return { ...item, baselineVersion: revision.version }
      // The work itself does not grow with the new dates: keep its duration for forecasts.
      const durationDays = item.durationDays ?? (item.isMilestone ? 0 : workDays(item.baselineStart, item.baselineEnd))
      return { ...item, baselineVersion: revision.version, baselineStart: next.start, baselineEnd: next.end, durationDays }
    })
    return { ...db, scheduleRevisions, scheduleItems }
  })
  toast(status === 'Approved' ? `Baseline v${revision.version} approved` : `Baseline v${revision.version} rejected`, status === 'Approved' ? 'positive' : 'warning')
}

// ---------- Manpower (PRD Module 4) ----------
/** Who keeps the master manpower list: a PM or an admin. */
export const canManageManpower = (role = getRole()) => role === 'admin' || role === 'pm'

function mayManageManpower() {
  if (canManageManpower()) return true
  toast(`As ${roleById[getRole()].label} you cannot change the manpower list`, 'warning')
  return false
}

/**
 * Add a person, or change one when `data.id` is set: { id?, name, role, type, company, skills
 * (comma separated text), hoursPerDay }. In-house people work for the DX team.
 */
export function saveManpower(data) {
  if (!mayManageManpower()) return null
  const db = getDb()
  const current = data.id ? db.manpower.find(m => m.id === data.id) : null
  const name = data.name.trim().replace(/\s+/g, ' ')
  const fields = {
    name,
    role: data.role.trim(),
    type: data.type,
    company: data.type === 'inhouse' ? data.company.trim() || INHOUSE_COMPANY : data.company.trim(),
    skills: parseSkills(data.skills),
    hoursPerDay: Number(data.hoursPerDay),
  }
  const person = current
    ? { ...current, ...fields }
    : { id: manpowerId(name, db.manpower), ...fields, active: true, inactiveSince: null, inactiveReason: null }
  updateDb(db => ({ ...db, manpower: current ? patchById(db.manpower, person.id, fields) : [...db.manpower, person] }))
  toast(current ? `${name} updated` : `${name} added to manpower`)
  return person
}

/**
 * Deactivate a person who left or no longer works on projects (with an optional reason), or bring
 * them back. Their assignments stay; an inactive person is hidden from the load heatmap.
 */
export function setManpowerActive(id, active, reason = '') {
  if (!mayManageManpower()) return false
  const person = getDb().manpower.find(m => m.id === id)
  if (!person) return false
  const patch = active
    ? { active: true, inactiveSince: null, inactiveReason: null }
    : { active: false, inactiveSince: TODAY, inactiveReason: reason.trim() || null }
  updateDb(db => ({ ...db, manpower: patchById(db.manpower, id, patch) }))
  toast(active ? `${person.name} is active again` : `${person.name} deactivated`, active ? 'positive' : 'warning')
  return true
}

// An assignment saved although it takes someone over 100% keeps who accepted that, when and why.
const overloadAck = (data, person) => {
  const hit = data.overload?.find(o => o.person.id === person)
  return hit ? { overload: { at: TODAY, by: CURRENT_MEMBER_ID, peak: hit.peak, reason: data.overloadReason?.trim() || null } } : {}
}

/**
 * Assign people to a function or task: one allocation per person, { projectId, targetType,
 * targetId, from, to, note, rows: [{ person, percent }] }. With `overload` (from overloadCheck)
 * and an optional `overloadReason`, the lines that go over 100% record that it was accepted.
 */
export function assignPeople(data) {
  if (!mayManageManpower()) return null
  const db = getDb()
  const made = []
  for (const row of data.rows) {
    made.push({
      id: nextId([...db.allocations, ...made], 'AL-', 3),
      person: row.person,
      projectId: data.projectId,
      target: { type: data.targetType, id: data.targetId },
      percent: Number(row.percent),
      from: data.from,
      to: data.to,
      ...(data.note.trim() ? { note: data.note.trim() } : {}),
      ...overloadAck(data, row.person),
    })
  }
  updateDb(db => ({ ...db, allocations: [...db.allocations, ...made] }))
  const who = made.length === 1 ? db.manpower.find(m => m.id === made[0].person)?.name ?? made[0].person : `${made.length} people`
  const target = data.targetType === 'task' ? data.targetId : db.functions.find(f => f.id === data.targetId)?.code ?? data.targetId
  const over = made.filter(a => a.overload).length
  toast(over ? `${who} assigned to ${target}; ${over === 1 ? 'one person goes' : `${over} people go`} over 100%` : `${who} assigned to ${target}`, over ? 'warning' : 'positive')
  return made
}

/** Change one allocation: the same fields as assignPeople with a single row. */
export function updateAllocation(id, data) {
  if (!mayManageManpower()) return null
  const row = data.rows[0]
  const patch = {
    person: row.person,
    projectId: data.projectId,
    target: { type: data.targetType, id: data.targetId },
    percent: Number(row.percent),
    from: data.from,
    to: data.to,
    note: data.note.trim() || undefined,
    overload: overloadAck(data, row.person).overload,
  }
  updateDb(db => ({ ...db, allocations: patchById(db.allocations, id, patch) }))
  toast(patch.overload ? `${id} updated; over 100% accepted` : `${id} updated`, patch.overload ? 'warning' : 'positive')
  return { id, ...patch }
}

/** Take an allocation off; the person's load drops for its period. */
export function removeAllocation(id) {
  if (!mayManageManpower()) return false
  updateDb(db => ({ ...db, allocations: db.allocations.filter(a => a.id !== id) }))
  toast(`${id} removed`, 'warning')
  return true
}

// ---------- Backlog & Sprint (PRD Module 7) ----------
/** Who orders the backlog and plans sprints: a PM or an admin. */
export const canManageBacklog = (role = getRole()) => role === 'admin' || role === 'pm'

function mayManageBacklog() {
  if (canManageBacklog()) return true
  toast(`As ${roleById[getRole()].label} you cannot reorder the backlog`, 'warning')
  return false
}

/**
 * New backlog order. `ids` are the backlog items in their new order; they take the ranks they held
 * between them, so items in a sprint keep theirs. Items without a rank get ranks after the last one.
 * `movedId` names the item the person moved, for the toast; `silent` leaves the toast to the caller.
 */
export function rankBacklog(ids, movedId, { silent = false } = {}) {
  if (!mayManageBacklog()) return false
  const db = getDb()
  const items = ids.map(id => db.tasks.find(t => t.id === id)).filter(Boolean)
  const top = Math.max(0, ...db.tasks.map(t => t.rank ?? 0))
  let extra = top
  const ranks = items.map(t => t.rank ?? ++extra).sort((x, y) => x - y)
  const next = new Map(items.map((t, i) => [t.id, ranks[i]]))
  updateDb(d => ({ ...d, tasks: d.tasks.map(t => (next.has(t.id) && next.get(t.id) !== t.rank ? { ...t, rank: next.get(t.id) } : t)) }))
  const at = ids.indexOf(movedId)
  if (at >= 0 && !silent) toast(`${movedId} is now ${at + 1} of ${ids.length} in the backlog`)
  return true
}


/**
 * Add a backlog item or change one (Story, Task or Bug of a project). A new item goes to the top or
 * the bottom of the backlog (`draft.place`), or into a sprint. Returns the item's id, or null.
 */
export function saveBacklogItem(draft, projectId) {
  if (!mayManageBacklog()) return null
  const db = getDb()
  const fields = {
    title: draft.title.trim(),
    type: draft.type,
    priority: draft.priority,
    points: draft.points === '' ? undefined : Number(draft.points),
    estimate: Number(draft.estimate),
    due: draft.due,
    assignee: draft.assignee,
    sprint: draft.sprint || undefined,
    description: draft.description.trim() || undefined,
  }
  if (draft.id) {
    const before = db.tasks.find(t => t.id === draft.id)
    if (!before) return null
    const sprintName = id => db.sprints.find(s => s.id === id)?.name ?? 'Backlog'
    const moved = (before.sprint ?? '') !== (fields.sprint ?? '')
    const pointsChanged = (before.points ?? null) !== (fields.points ?? null)
    if (!updateTask(draft.id, fields, `${draft.id} saved`)) return null
    const extra = [
      moved ? { at: stamp(), by: CURRENT_MEMBER_ID, kind: 'field', text: `Sprint ${sprintName(before.sprint)} → ${sprintName(fields.sprint)}` } : null,
      pointsChanged ? { at: stamp(), by: CURRENT_MEMBER_ID, kind: 'field', text: `Story points ${before.points ?? 'none'} → ${fields.points ?? 'none'}` } : null,
    ].filter(Boolean)
    if (extra.length) updateDb(d => ({ ...d, tasks: patchById(d.tasks, draft.id, t => withHistory(t, extra)) }))
    return draft.id
  }
  const ranks = db.tasks.filter(t => t.target?.type === 'project' && t.target.id === projectId && t.rank != null).map(t => t.rank)
  const rank = draft.place === 'top' ? Math.min(1, ...ranks) - 1 : Math.max(0, ...ranks) + 1
  const task = {
    id: nextId(db.tasks, 'TSK-'),
    status: 'open',
    target: { type: 'project', id: projectId },
    labels: [],
    reporter: CURRENT_MEMBER_ID,
    rank,
    ...Object.fromEntries(Object.entries(fields).filter(([, v]) => v !== undefined)),
    history: [{ at: stamp(), by: CURRENT_MEMBER_ID, kind: 'status', text: `Created as Open in ${fields.sprint ? db.sprints.find(s => s.id === fields.sprint)?.name : 'the backlog'}` }],
  }
  updateDb(d => ({
    ...d,
    tasks: [task, ...d.tasks],
    projects: patchById(d.projects, projectId, p => ({ tasks: p.tasks + 1 })),
  }))
  toast(`${task.id} added to ${fields.sprint ? db.sprints.find(s => s.id === fields.sprint)?.name : `the ${draft.place === 'top' ? 'top' : 'bottom'} of the backlog`}`)
  return task.id
}

/** Delete a backlog item that has no work, sub-tasks or assignments on it (lib/backlog deleteBlockers). */
export function deleteBacklogItem(id) {
  if (!mayManageBacklog()) return false
  const task = getDb().tasks.find(t => t.id === id)
  if (!task) return false
  const blockers = deleteBlockers(getDb(), task)
  if (blockers.length) {
    toast(`${id} cannot be deleted: ${blockers.join(', ')}`, 'warning')
    return false
  }
  updateDb(d => ({
    ...d,
    tasks: d.tasks.filter(t => t.id !== id).map(t => (t.links?.some(l => l.id === id) ? { ...t, links: t.links.filter(l => l.id !== id) } : t)),
    projects: task.target?.type === 'project' ? patchById(d.projects, task.target.id, p => ({ tasks: Math.max(0, p.tasks - 1) })) : d.projects,
  }))
  toast(`${id} deleted`, 'warning')
  return true
}

/**
 * Create a sprint or change a planned one, with the items planned into it (`itemIds`). Items taken
 * out go back to the backlog with their rank; items due after the sprint's last day become due on it.
 * Returns the sprint id, or null.
 */
export function saveSprintPlan(draft, projectId, itemIds) {
  if (!canManageBacklog()) {
    toast(`As ${roleById[getRole()].label} you cannot plan sprints`, 'warning')
    return null
  }
  const db = getDb()
  const project = db.projects.find(p => p.id === projectId)
  let id = draft.id
  if (!id) {
    const base = `SPR-${(project?.code ?? projectId).split('-')[0].toUpperCase()}`
    let n = db.sprints.filter(s => s.projectId === projectId).length + 1
    while (db.sprints.some(s => s.id === `${base}-${n}`)) n++
    id = `${base}-${n}`
  }
  const sprint = { name: draft.name.trim(), goal: draft.goal.trim(), start: draft.start, end: draft.end }
  const chosen = new Set(itemIds)
  const name = sprint.name
  const entry = text => ({ at: stamp(), by: CURRENT_MEMBER_ID, kind: 'field', text })
  let moved = 0
  updateDb(d => ({
    ...d,
    sprints: draft.id
      ? patchById(d.sprints, id, sprint)
      : [...d.sprints, { id, projectId, state: 'planned', ...sprint }],
    tasks: d.tasks.map(t => {
      const inIt = t.sprint === id
      if (chosen.has(t.id) && !inIt) {
        moved++
        const due = t.due > sprint.end ? sprint.end : t.due
        return withHistory({ ...t, sprint: id, due }, [entry(`Sprint ${d.sprints.find(s => s.id === t.sprint)?.name ?? 'Backlog'} → ${name}`), ...(due !== t.due ? [entry(`Due date moved to ${formatDate(sprint.end)}, the last day of ${name}`)] : [])])
      }
      if (inIt && !chosen.has(t.id)) {
        moved++
        return withHistory({ ...t, sprint: undefined }, [entry(`Sprint ${name} → Backlog`)])
      }
      if (inIt && t.due > sprint.end) return withHistory({ ...t, due: sprint.end }, [entry(`Due date moved to ${formatDate(sprint.end)}, the last day of ${name}`)])
      return t
    }),
  }))
  toast(draft.id ? `${name} saved${moved ? `; ${moved} ${moved === 1 ? 'item' : 'items'} moved` : ''}` : `${name} planned with ${itemIds.length} ${itemIds.length === 1 ? 'item' : 'items'}`)
  return id
}

/**
 * Move an item between the backlog and a sprint, or from one sprint to another (`sprintId` null
 * for the backlog). Only open sprints take items, and a Done item stays where it was finished. An
 * item due after its new sprint's last day becomes due on it. Returns true when moved.
 */
export function moveToSprint(id, sprintId) {
  if (!canManageBacklog()) {
    toast(`As ${roleById[getRole()].label} you cannot move items between sprints`, 'warning')
    return false
  }
  const db = getDb()
  const task = db.tasks.find(t => t.id === id)
  if (!task) return false
  const from = db.sprints.find(s => s.id === task.sprint)
  const to = sprintId ? db.sprints.find(s => s.id === sprintId) : null
  if ((task.sprint ?? null) === (sprintId ?? null)) return false
  if (task.status === 'done') {
    toast(`${id} is Done; it stays in ${from?.name ?? 'the backlog'}`, 'warning')
    return false
  }
  if (sprintId && (!to || to.state === 'closed')) {
    toast(`${to?.name ?? 'That sprint'} is closed and takes no more items`, 'warning')
    return false
  }
  const due = to && task.due > to.end ? to.end : task.due
  const entries = [{ at: stamp(), by: CURRENT_MEMBER_ID, kind: 'field', text: `Sprint ${from?.name ?? 'Backlog'} → ${to?.name ?? 'Backlog'}` }]
  if (due !== task.due) entries.push({ at: stamp(), by: CURRENT_MEMBER_ID, kind: 'field', text: `Due date moved to ${formatDate(due)}, the last day of ${to.name}` })
  updateDb(d => ({ ...d, tasks: patchById(d.tasks, id, t => withHistory({ ...t, sprint: sprintId || undefined, due }, entries)) }))
  const pts = task.points != null ? ` (${task.points} ${task.points === 1 ? 'pt' : 'pts'})` : ''
  if (to?.state === 'active') toast(`${id} added to ${to.name}, which is running: its scope grows${pts}`, 'warning')
  else if (from?.state === 'active') toast(`${id} taken out of ${from.name}, which is running${pts}`, 'warning')
  else toast(`${id} moved to ${to?.name ?? 'the backlog'}`)
  return true
}

/**
 * Start a planned sprint. A project runs one sprint at a time. What the sprint holds at the start
 * is kept as its commitment (points), so scope added later shows as such.
 */
export function startSprint(id) {
  if (!canManageBacklog()) {
    toast(`As ${roleById[getRole()].label} you cannot start a sprint`, 'warning')
    return false
  }
  const db = getDb()
  const sprint = db.sprints.find(s => s.id === id)
  if (!sprint || sprint.state !== 'planned') return false
  const running = db.sprints.find(s => s.projectId === sprint.projectId && s.state === 'active')
  if (running) {
    toast(`${running.name} is still running; complete it first`, 'warning')
    return false
  }
  const items = db.tasks.filter(t => t.sprint === id && isPlanItem(t))
  const committed = items.reduce((s, t) => s + (t.points ?? 0), 0)
  updateDb(d => ({ ...d, sprints: patchById(d.sprints, id, { state: 'active', startedAt: stamp(), committed, committedIds: items.map(t => t.id) }) }))
  toast(`${sprint.name} started with ${items.length} ${items.length === 1 ? 'item' : 'items'}, ${committed} ${committed === 1 ? 'pt' : 'pts'}`)
  return true
}

/**
 * Complete the running sprint. It closes with the points it committed and completed and an optional
 * review note. Each unfinished item goes where `moves` says (item id → a planned sprint's id, 'new'
 * for a sprint created here from `newSprint`, or '' for the backlog); sub-tasks follow their parent.
 */
export function completeSprint(id, { moves = {}, note = '', newSprint = null } = {}) {
  if (!canManageBacklog()) {
    toast(`As ${roleById[getRole()].label} you cannot complete a sprint`, 'warning')
    return false
  }
  const db = getDb()
  const sprint = db.sprints.find(s => s.id === id)
  if (!sprint || sprint.state !== 'active') return false
  const all = db.tasks.filter(t => t.sprint === id)
  const items = all.filter(isPlanItem)
  const open = items.filter(t => t.status !== 'done')
  const completed = items.filter(t => t.status === 'done').reduce((s, t) => s + (t.points ?? 0), 0)
  const committed = sprint.committed ?? items.reduce((s, t) => s + (t.points ?? 0), 0)

  // A new sprint for carried items, when one was asked for.
  const wantsNew = open.some(t => moves[t.id] === 'new')
  let created = null
  if (wantsNew) {
    if (!newSprint) return false
    const project = db.projects.find(p => p.id === sprint.projectId)
    const base = `SPR-${(project?.code ?? sprint.projectId).split('-')[0].toUpperCase()}`
    let n = db.sprints.filter(s => s.projectId === sprint.projectId).length + 1
    while (db.sprints.some(s => s.id === `${base}-${n}`)) n++
    created = { id: `${base}-${n}`, projectId: sprint.projectId, state: 'planned', name: newSprint.name.trim(), goal: newSprint.goal?.trim() ?? '', start: newSprint.start, end: newSprint.end }
  }
  const sprints = [...db.sprints, ...(created ? [created] : [])]
  const destination = t => {
    const parentMove = t.parentId && all.some(x => x.id === t.parentId) ? moves[t.parentId] : undefined
    const where = isPlanItem(t) ? moves[t.id] : parentMove
    if (where === 'new') return created
    return sprints.find(s => s.id === where && s.state === 'planned') ?? null
  }
  const entry = text => ({ at: stamp(), by: CURRENT_MEMBER_ID, kind: 'field', text })
  const counts = new Map()
  updateDb(d => ({
    ...d,
    sprints: [
      ...patchById(d.sprints, id, { state: 'closed', closedAt: stamp(), committed, completed, carried: open.length, review: note.trim() || undefined }),
      ...(created ? [created] : []),
    ],
    tasks: d.tasks.map(t => {
      if (t.sprint !== id || t.status === 'done') return t
      const to = destination(t)
      if (isPlanItem(t)) counts.set(to?.name ?? 'the backlog', (counts.get(to?.name ?? 'the backlog') ?? 0) + 1)
      const due = to && t.due > to.end ? to.end : t.due
      return withHistory({ ...t, sprint: to?.id, due }, [entry(`Sprint ${sprint.name} → ${to?.name ?? 'Backlog'} (not finished when ${sprint.name} closed)`)])
    }),
  }))
  const where = [...counts].map(([name, n]) => `${n} to ${name}`).join(', ')
  toast(`${sprint.name} completed: ${completed} of ${committed} pts${where ? `; unfinished: ${where}` : ''}`)
  return true
}
