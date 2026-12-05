import { useMemo, useState } from 'react'
import Icon from '../../components/ui/Icon.jsx'
import PageHeader from '../../components/ui/PageHeader.jsx'
import { PROJECT_CATEGORIES, PROJECTS, REPORTING_PERIOD } from '../../data/portfolio.js'
import { STATUS_RANK } from '../../data/status.js'
import KpiRow from './KpiRow.jsx'
import ProjectTable from './ProjectTable.jsx'
import ProjectSpotlight from './ProjectSpotlight.jsx'
import MilestoneList from './MilestoneList.jsx'
import AttentionList from './AttentionList.jsx'
import './dashboard.css'

// Sort keys that read naturally A→Z by default; numeric/status keys start descending.
const ASC_FIRST = new Set(['name', 'target'])

function sortProjects(list, { key, dir }) {
  const sign = dir === 'asc' ? 1 : -1
  return [...list].sort((a, b) => {
    if (key === 'name') return a.name.localeCompare(b.name) * sign
    if (key === 'progress') return (a.actual - b.actual) * sign
    if (key === 'target') return a.target.localeCompare(b.target) * sign
    if (key === 'overdue') return (a.overdue - b.overdue) * sign
    return (STATUS_RANK[a.status] - STATUS_RANK[b.status]) * sign
  })
}

// Task-weighted plan and actual % across the portfolio.
function weightedProgress(projects) {
  const totals = projects.reduce(
    (acc, p) => ({ plan: acc.plan + p.plan * p.tasks, actual: acc.actual + p.actual * p.tasks, weight: acc.weight + p.tasks }),
    { plan: 0, actual: 0, weight: 0 },
  )
  return { planPct: Math.round(totals.plan / totals.weight), actualPct: Math.round(totals.actual / totals.weight) }
}

/** Route "/projects": Project Management — portfolio briefing across DX After Order, DX Before Order and CR projects. Mock data only. */
export default function PortfolioDashboard() {
  const [selectedId, setSelectedId] = useState('crm')
  const [sort, setSort] = useState({ key: 'status', dir: 'asc' })
  const [category, setCategory] = useState('all')

  const selected = PROJECTS.find(p => p.id === selectedId) ?? PROJECTS[0]
  const { planPct, actualPct } = useMemo(() => weightedProgress(PROJECTS), [])
  const rows = useMemo(
    () => sortProjects(category === 'all' ? PROJECTS : PROJECTS.filter(p => p.category === category), sort),
    [sort, category],
  )
  const categoryOptions = [
    { value: 'all', label: 'All', count: PROJECTS.length },
    ...Object.entries(PROJECT_CATEGORIES).map(([value, meta]) => ({
      value,
      label: meta.short,
      count: PROJECTS.filter(p => p.category === value).length,
    })),
  ]
  const offTrack = PROJECTS.filter(p => p.status !== 'on-track').length
  const overdue = PROJECTS.reduce((sum, p) => sum + p.overdue, 0)
  const tasks = PROJECTS.reduce((sum, p) => sum + p.tasks, 0)
  const attention = useMemo(
    () =>
      PROJECTS.filter(p => p.status !== 'on-track')
        .sort((a, b) => STATUS_RANK[a.status] - STATUS_RANK[b.status] || (a.actual - a.plan) - (b.actual - b.plan))
        .slice(0, 3),
    [],
  )

  function toggleSort(key) {
    setSort(prev =>
      prev.key === key
        ? { key, dir: prev.dir === 'asc' ? 'desc' : 'asc' }
        : { key, dir: ASC_FIRST.has(key) ? 'asc' : 'desc' },
    )
  }

  return (
    <main className="page" data-node-id="dashboard.main">
      <div className="layout-stack">
        <PageHeader
          nodeId="dashboard.header"
          eyebrow={REPORTING_PERIOD}
          title="Portfolio briefing"
          summary={`${PROJECTS.length} active projects · ${offTrack} need attention · ${overdue} overdue tasks across ${tasks.toLocaleString('en-US')} tasks`}
          actions={
            <>
              <button type="button" className="btn btn--secondary">
                <Icon name="download" />
                Export brief
              </button>
              <button type="button" className="btn btn--primary">
                <Icon name="plus" />
                New project
              </button>
            </>
          }
        />

        <KpiRow planPct={planPct} actualPct={actualPct} />

        <section className="pf-board" data-node-id="dashboard.board">
          <ProjectTable
            rows={rows}
            selectedId={selected.id}
            onSelect={setSelectedId}
            sort={sort}
            onSort={toggleSort}
            category={category}
            onCategory={setCategory}
            categoryOptions={categoryOptions}
          />
          <section className="pf-detail" data-node-id="dashboard.detail">
            <ProjectSpotlight project={selected} />
            <MilestoneList />
          </section>
        </section>

        <AttentionList projects={attention} onSelect={setSelectedId} />
      </div>
    </main>
  )
}
