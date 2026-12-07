// Prototype data store: every page reads and changes the same mock data set.
// Front-end only. Changes are kept in localStorage so the prototype survives a refresh;
// "Reset demo data" restores the seed. Replace with API calls when the backend exists.
import { useSyncExternalStore } from 'react'
import { PROJECTS } from '../data/portfolio.js'
import { TICKETS, IMPORT_BATCHES } from '../data/tickets.js'
import { TASKS } from '../data/tasks.js'
import { WORKLOGS } from '../data/worklogs.js'
import { CHANGE_REQUESTS } from '../data/changeRequests.js'
import { PRESALES } from '../data/presales.js'
import { MAINTENANCE_AGREEMENTS } from '../data/maintenance.js'
import { REPORT_ENTRIES } from '../data/reportEntries.js'
import { NOTIFICATIONS } from '../data/notifications.js'
import { DEPARTMENTS, STAKEHOLDERS } from '../data/stakeholders.js'
import { MEETINGS } from '../data/meetings.js'
import { MODULES, FUNCTIONS } from '../data/functions.js'
import { SCHEDULE_ITEMS, SCHEDULE_REVISIONS } from '../data/schedule.js'
import { BOARD_COLUMNS } from '../data/kanban.js'
import { DAILY_ENTRIES, DOC_PLANS } from '../data/dailyProgress.js'
import { ALLOCATIONS, MANPOWER } from '../data/resources.js'
import { SPRINTS } from '../data/sprints.js'

// Bump the version when the seed shape changes, so old saves do not hide new demo data.
const STORAGE_KEY = 'dxhub-prototype-v3'

function seed() {
  return structuredClone({
    projects: PROJECTS,
    tickets: TICKETS,
    importBatches: IMPORT_BATCHES,
    tasks: TASKS,
    worklogs: WORKLOGS,
    changeRequests: CHANGE_REQUESTS,
    presales: PRESALES,
    agreements: MAINTENANCE_AGREEMENTS,
    reportEntries: REPORT_ENTRIES,
    notifications: NOTIFICATIONS,
    departments: DEPARTMENTS,
    stakeholders: STAKEHOLDERS,
    meetings: MEETINGS,
    modules: MODULES,
    functions: FUNCTIONS,
    scheduleItems: SCHEDULE_ITEMS,
    scheduleRevisions: SCHEDULE_REVISIONS,
    boardColumns: BOARD_COLUMNS,
    phaseNames: [],
    docPlans: DOC_PLANS,
    dailyEntries: DAILY_ENTRIES,
    manpower: MANPOWER,
    allocations: ALLOCATIONS,
    sprints: SPRINTS,
  })
}

function load() {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY)
    if (!raw) return null
    const saved = JSON.parse(raw)
    const base = seed()
    // Keep only known collections so a stale save cannot break the app.
    return Object.fromEntries(Object.keys(base).map(key => [key, Array.isArray(saved[key]) ? saved[key] : base[key]]))
  } catch {
    return null
  }
}

let state = load() ?? seed()
const listeners = new Set()

function emit() {
  for (const listener of listeners) listener()
}

function subscribe(listener) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function getDb() {
  return state
}

/** Apply an immutable update to the whole data set and persist it. */
export function updateDb(updater) {
  state = updater(state)
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state))
    storageFull = false
  } catch {
    // Storage full (large flow pictures) or blocked: keep working in memory.
    if (!storageFull) toast('Browser storage is full: this change works now but is not kept after a reload', 'warning')
    storageFull = true
  }
  emit()
}

let storageFull = false

export function resetDb() {
  state = seed()
  try {
    window.localStorage.removeItem(STORAGE_KEY)
  } catch {
    /* ignore */
  }
  emit()
}

/** Subscribe a component to the data set. */
export function useDb() {
  return useSyncExternalStore(subscribe, getDb)
}

// ---- Toasts: short confirmations after an action (not persisted) ----
let toasts = []
const toastListeners = new Set()
let toastSeq = 0

export function toast(message, tone = 'positive') {
  const id = ++toastSeq
  toasts = [...toasts, { id, message, tone }].slice(-3)
  toastListeners.forEach(l => l())
  window.setTimeout(() => dismissToast(id), 3600)
}

export function dismissToast(id) {
  toasts = toasts.filter(t => t.id !== id)
  toastListeners.forEach(l => l())
}

export function useToasts() {
  return useSyncExternalStore(
    l => {
      toastListeners.add(l)
      return () => toastListeners.delete(l)
    },
    () => toasts,
  )
}
