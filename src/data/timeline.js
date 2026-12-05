// Builds Gantt rows for the Overall Timeline from projects and maintenance agreements.
import { PROJECT_CATEGORIES, PROJECTS } from './portfolio.js'
import { MAINTENANCE_AGREEMENTS } from './maintenance.js'
import { TODAY } from '../lib/dates.js'

const MA_GROUP = 'Active Maintenance Agreements'

/** One row per project and per active/upcoming MA, grouped by category. */
export function timelineRows() {
  const projectRows = Object.entries(PROJECT_CATEGORIES).flatMap(([category, meta]) =>
    PROJECTS.filter(p => p.category === category).map(p => ({
      id: p.id,
      group: meta.label,
      groupKey: category,
      label: p.name,
      sublabel: p.code,
      start: p.start,
      end: p.target,
      tone: meta.tone,
    })),
  )
  const maRows = MAINTENANCE_AGREEMENTS.filter(ma => ma.end >= TODAY).map(ma => ({
    id: ma.id,
    group: MA_GROUP,
    groupKey: 'ma',
    label: ma.name,
    sublabel: ma.id,
    start: ma.start,
    end: ma.end,
    tone: 'positive',
  }))
  return [...projectRows, ...maRows]
}

/** One summary row per group: earliest start to latest end, with an item count. */
export function timelineSummaryRows() {
  const groups = new Map()
  for (const row of timelineRows()) {
    const g = groups.get(row.groupKey) ?? { id: row.groupKey, label: row.group, start: row.start, end: row.end, tone: row.tone, count: 0 }
    g.start = row.start < g.start ? row.start : g.start
    g.end = row.end > g.end ? row.end : g.end
    g.count += 1
    groups.set(row.groupKey, g)
  }
  return [...groups.values()].map(g => ({ ...g, sublabel: `${g.count} ${g.count === 1 ? 'item' : 'items'}` }))
}

export const TIMELINE_GROUPS = [
  ...Object.entries(PROJECT_CATEGORIES).map(([value, meta]) => ({ value, label: meta.short })),
  { value: 'ma', label: 'Maintenance' },
]
