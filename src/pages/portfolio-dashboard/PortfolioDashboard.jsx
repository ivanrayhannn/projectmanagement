import { useMemo, useState } from 'react'
import Icon from '../../components/ui/Icon.jsx'
import { BRIEFING_SUMMARY, PROJECTS, REPORTING_PERIOD } from '../../data/portfolio.js'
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

/** Route "/": Project & Portfolio Dashboard ("Portfolio briefing"). Mock data only. */
export default function PortfolioDashboard() {
  const [selectedId, setSelectedId] = useState('crm')
  const [sort, setSort] = useState({ key: 'status', dir: 'asc' })

  const selected = PROJECTS.find(p => p.id === selectedId) ?? PROJECTS[0]
  const { planPct, actualPct } = useMemo(() => weightedProgress(PROJECTS), [])
  const rows = useMemo(() => sortProjects(PROJECTS, sort), [sort])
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
    <main className="pf-main" data-node-id="dashboard.main">
      <div className="layout-stack">
        <section className="pf-header" data-node-id="dashboard.header">
          <div className="pf-header__text">
            <span className="pf-eyebrow label-mono">
              <Icon name="clock" />
              {REPORTING_PERIOD}
            </span>
            <h1 className="pf-title" data-node-id="dashboard.title">Portfolio briefing</h1>
            <p className="pf-summary">{BRIEFING_SUMMARY}</p>
          </div>
          <div className="layout-cluster">
            <button type="button" className="btn btn--secondary">
              <Icon name="download" />
              Export brief
            </button>
            <a href="#/projects" className="btn btn--primary">
              <Icon name="plus" />
              New project
            </a>
          </div>
        </section>

        <KpiRow planPct={planPct} actualPct={actualPct} />

        <section className="pf-board" data-node-id="dashboard.board">
          <ProjectTable rows={rows} selectedId={selected.id} onSelect={setSelectedId} sort={sort} onSort={toggleSort} />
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
