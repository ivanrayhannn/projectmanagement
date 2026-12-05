// Lookups across the mock data so pages can resolve links (ticket ↔ task ↔ project ↔ MA ↔ person).
import { TEAM } from './team.js'
import { PROJECTS } from './portfolio.js'
import { MAINTENANCE_AGREEMENTS } from './maintenance.js'
import { TASKS } from './tasks.js'
import { TICKETS } from './tickets.js'
import { PRESALES } from './presales.js'

const index = list => Object.fromEntries(list.map(item => [item.id, item]))

export const memberById = index(TEAM)
export const projectById = index(PROJECTS)
export const maById = index(MAINTENANCE_AGREEMENTS)
export const taskById = index(TASKS)
export const ticketById = index(TICKETS)
export const presalesById = index(PRESALES)

/** Display info for a link target {type, id}: label, code and route. */
export function describeTarget(target) {
  if (!target) return null
  if (target.type === 'project') {
    const p = projectById[target.id]
    return { kind: 'Project', code: p.code, label: p.name, href: '#/projects' }
  }
  if (target.type === 'ma') {
    const ma = maById[target.id]
    return { kind: 'MA', code: ma.id, label: ma.name, href: '#/maintenance' }
  }
  if (target.type === 'presales') {
    const ps = presalesById[target.id]
    return { kind: 'Presales', code: ps.id, label: ps.title, href: '#/presales' }
  }
  return null
}
