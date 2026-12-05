import Icon from './Icon.jsx'

// One KPI tile: mono label + delta, big value (+ optional suffix), a visual slot, footnote.
export default function KpiCard({ id, icon, label, value, suffix, delta, deltaTone, foot, children }) {
  return (
    <article className="card kpi" data-node-id={'dashboard.kpi.' + id}>
      <div className="kpi__head">
        <span className="kpi__label label-mono">
          <Icon name={icon} />
          {label}
        </span>
        <span className="kpi__delta" style={{ color: deltaTone }}>{delta}</span>
      </div>
      <div className="kpi__value-row">
        <span className="kpi__value">{value}</span>
        {suffix ? <span className="kpi__suffix">{suffix}</span> : null}
      </div>
      {children}
      <span className="kpi__foot">{foot}</span>
    </article>
  )
}
