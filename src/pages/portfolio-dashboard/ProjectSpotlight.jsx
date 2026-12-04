import Icon from '../../components/ui/Icon.jsx'
import StatusPill from '../../components/ui/StatusPill.jsx'
import { STATUS } from '../../data/status.js'
import SCurve from './SCurve.jsx'

// Detail panel for the selected project: status, key numbers, S-curve, latest note, owner + CTA.
export default function ProjectSpotlight({ project }) {
  const stats = [
    { label: 'Actual', value: project.actual + '%' },
    { label: 'Plan', value: project.plan + '%' },
    { label: 'Tasks', value: String(project.tasks) },
    { label: 'Overdue', value: String(project.overdue) },
  ]

  return (
    <article className="pf-spotlight" aria-live="polite">
      <div className="pf-spotlight__head">
        <div className="pf-wrap-row">
          <StatusPill status={project.status} />
          <span className="pf-mono-faint">{project.code} · Baseline v2</span>
        </div>
        <h2 className="card-title pf-spotlight__title">{project.name}</h2>
        <div className="pf-wrap-row">
          {stats.map(item => (
            <span key={item.label} className="pf-stat-chip">
              {item.label}
              <strong>{item.value}</strong>
            </span>
          ))}
        </div>
      </div>

      <div className="pf-section-rule">
        <h3 className="label-mono">S-curve · plan vs actual</h3>
        <span className="pf-hint">10 weeks</span>
      </div>

      <SCurve key={project.id} values={project.scurve} plan={project.plan} />

      <p className={'pf-note tone-' + project.status}>
        <Icon name={STATUS[project.status].icon} />
        <span>{project.note}</span>
      </p>

      <div className="pf-spotlight__foot">
        <span className="pf-owner">
          <Icon name="user-round" />
          {project.pic} · target {project.target}
        </span>
        <div className="layout-cluster">
          <a href="#/schedule" className="btn btn--secondary">
            <Icon name="gantt-chart" />
            Open project
          </a>
        </div>
      </div>
    </article>
  )
}
