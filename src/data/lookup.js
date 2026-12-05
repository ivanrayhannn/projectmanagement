// Lookups across the prototype data set (ticket ↔ task ↔ project ↔ MA ↔ person).
// Records come from the live store (src/store/db.js), so new and edited items resolve too.
import { TEAM } from './team.js'
import { getDb } from '../store/db.js'

export const memberById = Object.fromEntries(TEAM.map(m => [m.id, m]))

const find = (collection, id) => getDb()[collection].find(item => item.id === id)

export const getProject = id => find('projects', id)
export const getAgreement = id => find('agreements', id)
export const getTask = id => find('tasks', id)
export const getTicket = id => find('tickets', id)
export const getPresales = id => find('presales', id)
export const getChangeRequest = id => find('changeRequests', id)

export const targetKey = target => `${target.type}:${target.id}`

/** Display info for a link target {type, id}: label, code and a deep link that opens the record. */
export function describeTarget(target) {
  if (!target) return null
  if (target.type === 'project') {
    const p = getProject(target.id)
    if (!p) return null
    return { kind: 'Project', code: p.code, label: p.name, href: `#/projects?id=${p.id}` }
  }
  if (target.type === 'ma') {
    const ma = getAgreement(target.id)
    if (!ma) return null
    return { kind: 'MA', code: ma.id, label: ma.name, href: `#/maintenance?id=${ma.id}` }
  }
  if (target.type === 'presales') {
    const ps = getPresales(target.id)
    if (!ps) return null
    return { kind: 'Presales', code: ps.id, label: ps.title, href: `#/presales?id=${ps.id}` }
  }
  return null
}

/** Every project and MA a task or ticket can be charged to, for select fields. */
export function targetOptions(db, { includePresales = false } = {}) {
  const options = [
    ...db.projects.map(p => ({ value: `project:${p.id}`, label: `${p.code} · ${p.name}`, group: 'Projects' })),
    ...db.agreements.map(ma => ({ value: `ma:${ma.id}`, label: `${ma.id} · ${ma.name}`, group: 'Maintenance agreements' })),
  ]
  if (includePresales) {
    options.push(...db.presales.map(ps => ({ value: `presales:${ps.id}`, label: `${ps.id} · ${ps.title}`, group: 'Presales' })))
  }
  return options
}

export function parseTargetKey(key) {
  const [type, ...rest] = key.split(':')
  return { type, id: rest.join(':') }
}

/** Next sequential id like TSK-213 from the existing ids with the same prefix. */
export function nextId(list, prefix, width = 3) {
  const numbers = list.map(item => Number(String(item.id).slice(prefix.length))).filter(Number.isFinite)
  const next = (numbers.length ? Math.max(...numbers) : 0) + 1
  return prefix + String(next).padStart(width, '0')
}
