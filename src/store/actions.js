// Prototype actions: every create/update the UI can do, applied to the shared mock data set.
// Each action updates the store (src/store/db.js) and shows a short toast. No API calls.
import { getDb, updateDb, toast } from './db.js'
import { memberById, nextId } from '../data/lookup.js'
import { CURRENT_MEMBER_ID } from '../data/team.js'
import { TODAY } from '../lib/dates.js'

const me = () => memberById[CURRENT_MEMBER_ID].name.split(' ')[0]
const patchById = (list, id, patch) => list.map(item => (item.id === id ? { ...item, ...(typeof patch === 'function' ? patch(item) : patch) } : item))

// ---------- Projects ----------
export function createProject(data, { silent = false } = {}) {
  const db = getDb()
  const id = 'prj-' + Date.now().toString(36)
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

export function updateTask(id, patch, message = 'Task updated') {
  const before = getDb().tasks.find(t => t.id === id)
  const next = { ...before, ...patch }
  if (next.status !== 'pending') next.blocker = undefined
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
  const entry = {
    id: nextId(db.worklogs, 'WL-', 4),
    date: data.date || TODAY,
    member: data.member || CURRENT_MEMBER_ID,
    taskId: data.taskId,
    hours: Number(data.hours),
    activity: data.activity,
    status: 'logged',
  }
  updateDb(db => ({ ...db, worklogs: [entry, ...db.worklogs] }))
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
