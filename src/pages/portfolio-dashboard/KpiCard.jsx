import Icon from '../../components/ui/Icon.jsx'

// One KPI tile: mono label + delta, big value (+ optional suffix), a visual slot, footnote.
export default function KpiCard({ id, icon, label, value, suffix, delta, deltaTone, foot, children }) {
  return (
    <article className="card pf-kpi" data-node-id={'dashboard.kpi.' + id}>
      <div className="pf-kpi__head">
        <span className="pf-kpi__label label-mono">
          <Icon name={icon} />
          {label}
        </span>
        <span className="pf-kpi__delta" style={{ color: deltaTone }}>{delta}</span>
      </div>
      <div className="pf-kpi__value-row">
        <span className="pf-kpi__value">{value}</span>
        {suffix ? <span className="pf-kpi__suffix">{suffix}</span> : null}
      </div>
      {children}
      <span className="pf-kpi__foot">{foot}</span>
    </article>
  )
}
