import { Fragment } from 'react'
import Icon from '../../components/ui/Icon.jsx'
import ProgressBar from '../../components/ui/ProgressBar.jsx'
import KpiCard from './KpiCard.jsx'
import { KPI } from '../../data/portfolio.js'

// The four portfolio KPIs: total tasks, overdue, plan vs actual, manpower utilisation.
export default function KpiRow({ planPct, actualPct }) {
  const gap = actualPct - planPct
  return (
    <section aria-label="Portfolio KPIs" className="pf-kpi-grid" data-node-id="dashboard.kpis">
      <KpiCard
        id="tasks"
        icon="list-checks"
        label="Total tasks"
        value={KPI.tasks.value}
        delta={KPI.tasks.delta}
        deltaTone="var(--color-text-faint)"
        foot={KPI.tasks.foot}
      >
        <div className="pf-kpi__meter">
          <ProgressBar value={KPI.tasks.donePct} />
          <span className="pf-kpi__meter-label">{KPI.tasks.donePct}%</span>
        </div>
      </KpiCard>

      <KpiCard
        id="overdue"
        icon="alarm-clock"
        label="Overdue"
        value={KPI.overdue.value}
        delta={KPI.overdue.delta}
        deltaTone="var(--color-danger)"
        foot={KPI.overdue.foot}
      >
        <div className="pf-kpi__hotspots">
          {KPI.overdue.hotspots.map((spot, i) => (
            <Fragment key={spot.label}>
              {i > 0 ? <span className="pf-kpi__divider" aria-hidden="true"></span> : null}
              <span className="pf-kpi__hotspot-count" style={{ color: spot.tone }}>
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
        icon="trending-down"
        label="Plan vs actual"
        value={(gap > 0 ? '+' : '') + gap}
        suffix="pts"
        delta={gap < 0 ? 'Behind plan' : 'On plan'}
        deltaTone={gap < 0 ? 'var(--color-warning)' : 'var(--color-positive)'}
        foot={'Plan ' + planPct + '% · Actual ' + actualPct + '%'}
      >
        <div className="pf-kpi__meters">
          <div className="pf-kpi__meter">
            <span className="pf-kpi__meter-key">PLAN</span>
            <ProgressBar value={planPct} tone="var(--color-text-faint)" />
          </div>
          <div className="pf-kpi__meter">
            <span className="pf-kpi__meter-key">ACT</span>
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
        foot={KPI.manpower.foot}
      >
        <div className="pf-kpi__bands" aria-hidden="true">
          {KPI.manpower.bands.map(band => (
            <span key={band.tone} className="pf-kpi__band" style={{ flex: band.share, background: band.tone }}></span>
          ))}
        </div>
      </KpiCard>
    </section>
  )
}
