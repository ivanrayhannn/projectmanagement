import { Fragment } from 'react'
import Icon from '../../components/ui/Icon.jsx'
import ProgressBar from '../../components/ui/ProgressBar.jsx'
import KpiCard from '../../components/ui/KpiCard.jsx'
import { KPI } from '../../data/portfolio.js'

// Short project label for the overdue hotspots, e.g. "Core Banking Migration" → "Core Banking".
const shortName = name => name.split(/\s+/).slice(0, 2).join(' ')

// Task totals and the two projects with the most overdue tasks, from the project list.
export function taskFigures(projects) {
  const tasks = projects.reduce((sum, p) => sum + p.tasks, 0)
  const done = Math.round(projects.reduce((sum, p) => sum + (p.tasks * p.actual) / 100, 0))
  const overdue = projects.reduce((sum, p) => sum + p.overdue, 0)
  const open = tasks - done
  const hotspots = [...projects]
    .filter(p => p.overdue > 0)
    .sort((a, b) => b.overdue - a.overdue)
    .slice(0, 2)
    .map((p, i) => ({ count: p.overdue, label: shortName(p.name), tone: i === 0 ? 'var(--color-danger)' : 'var(--color-warning)', icon: i === 0 ? 'octagon-alert' : null }))
  return {
    tasks,
    done,
    donePct: tasks ? Math.round((done / tasks) * 100) : 0,
    overdue,
    overduePct: open ? Math.round((overdue / open) * 100) : 0,
    hotspots,
  }
}

// The four portfolio KPIs: total tasks, overdue, plan vs actual, manpower utilisation.
// `filtered`: the figures cover a subset, so the portfolio-wide mock deltas are hidden and manpower is marked as portfolio-wide.
export default function KpiRow({ projects, planPct, actualPct, filtered = false }) {
  const gap = actualPct - planPct
  const f = taskFigures(projects)
  const n = projects.length
  return (
    <section aria-label="Portfolio KPIs" className="kpi-grid" data-node-id="dashboard.kpis">
      <KpiCard
        id="tasks"
        icon="list-checks"
        label="Total tasks"
        value={f.tasks.toLocaleString('en-US')}
        delta={filtered ? null : KPI.tasks.delta}
        deltaTone="var(--color-text-faint)"
        foot={`Across ${n} ${n === 1 ? 'project' : 'projects'} · ${f.done.toLocaleString('en-US')} done`}
      >
        <div className="kpi__meter">
          <ProgressBar value={f.donePct} />
          <span className="kpi__meter-label">{f.donePct}%</span>
        </div>
      </KpiCard>

      <KpiCard
        id="overdue"
        icon="alarm-clock"
        label="Overdue"
        value={f.overdue.toLocaleString('en-US')}
        delta={filtered ? null : KPI.overdue.delta}
        deltaTone="var(--color-danger)"
        foot={`${f.overduePct}% of open tasks` + (filtered ? '' : ` · oldest ${KPI.overdue.oldest}`)}
      >
        <div className="kpi__hotspots">
          {f.hotspots.length === 0 ? <span>No overdue tasks</span> : null}
          {f.hotspots.map((spot, i) => (
            <Fragment key={spot.label}>
              {i > 0 ? <span className="kpi__divider" aria-hidden="true"></span> : null}
              <span className="kpi__hotspot-count" style={{ color: spot.tone }}>
                {spot.icon ? <Icon name={spot.icon} /> : null}
                {spot.count}
              </span>
              {spot.label}
            </Fragment>
          ))}
        </div>
      </KpiCard>

      <KpiCard
        id="plan-actual"
        icon={gap < 0 ? 'trending-down' : 'trending-up'}
        label="Plan vs actual"
        value={n === 0 ? '—' : (gap > 0 ? '+' : '') + gap}
        suffix={n === 0 ? null : 'pts'}
        delta={n === 0 ? null : gap < 0 ? 'Behind plan' : 'On plan'}
        deltaTone={gap < 0 ? 'var(--color-warning)' : 'var(--color-positive)'}
        foot={n === 0 ? 'No projects in view' : 'Plan ' + planPct + '% · Actual ' + actualPct + '%'}
      >
        <div className="kpi__meters">
          <div className="kpi__meter">
            <span className="kpi__meter-key">PLAN</span>
            <ProgressBar value={planPct} tone="var(--color-text-faint)" />
          </div>
          <div className="kpi__meter">
            <span className="kpi__meter-key">ACT</span>
            <ProgressBar value={actualPct} />
          </div>
        </div>
      </KpiCard>

      <KpiCard
        id="manpower"
        icon="users-round"
        label="Manpower util."
        value={KPI.manpower.value}
        suffix="%"
        delta={KPI.manpower.delta}
        deltaTone="var(--color-warning)"
        foot={filtered ? `Portfolio-wide · ${KPI.manpower.foot}` : KPI.manpower.foot}
      >
        <div className="kpi__bands" role="img" aria-label={'People by load: ' + KPI.manpower.bands.map(b => `${b.share}% ${b.label}`).join(', ')}>
          {KPI.manpower.bands.map(band => (
            <span key={band.tone} className="kpi__band" style={{ flex: band.share, background: band.tone }} title={`${band.share}% ${band.label}`}></span>
          ))}
        </div>
      </KpiCard>
    </section>
  )
}
