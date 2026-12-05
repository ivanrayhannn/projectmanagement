import Icon from '../../components/ui/Icon.jsx'
import StatusPill from '../../components/ui/StatusPill.jsx'
import { STATUS } from '../../data/status.js'
import Tag from '../../components/ui/Tag.jsx'
import { PROJECT_CATEGORIES } from '../../data/portfolio.js'
import { formatDate } from '../../lib/dates.js'
import SCurve from './SCurve.jsx'

// Detail panel for the selected project: status, category, key numbers, WBS S-curve (plan vs actual),
// latest note, recovery plan when off-track, owner + CTA.
export default function ProjectSpotlight({ project, onEdit, onAddTask }) {
  const stats = [
    { label: 'Actual', value: project.actual + '%' },
    { label: 'Plan', value: project.plan + '%' },
    { label: 'Tasks', value: String(project.tasks) },
    { label: 'Overdue', value: String(project.overdue) },
  ]

  return (
    <article className="pf-spotlight" aria-live="polite">
      <div className="pf-spotlight__head">
        <div className="wrap-row">
          <StatusPill status={project.status} />
          <Tag tone="accent">{PROJECT_CATEGORIES[project.category].short}</Tag>
          <span className="mono-faint">{project.code} · Baseline v2</span>
        </div>
        <h2 className="card-title pf-spotlight__title">{project.name}</h2>
        <div className="wrap-row">
          {stats.map(item => (
            <span key={item.label} className="pf-stat-chip">
              {item.label}
              <strong>{item.value}</strong>
            </span>
          ))}
        </div>
      </div>

      <div className="pf-section-rule">
        <h3 className="label-mono">WBS S-curve · plan vs actual</h3>
        <span className="hint">10 weeks</span>
      </div>

      <SCurve key={project.id + project.plan + project.actual} values={project.scurve} plan={project.plan} />

      <p className={'pf-note tone-' + project.status}>
        <Icon name={STATUS[project.status].icon} />
        <span>{project.note}</span>
      </p>

      {project.recovery ? (
        <div className="pf-recovery">
          <h3 className="label-mono section-label">Recovery plan</h3>
          <ol>
            {project.recovery.map(step => <li key={step}>{step}</li>)}
          </ol>
        </div>
      ) : null}

      <div className="pf-spotlight__foot">
        <span className="pf-owner">
          <Icon name="user-round" />
          {project.pic} · target {formatDate(project.target)}
        </span>
        <div className="layout-cluster">
          <button type="button" className="btn btn--secondary" onClick={onEdit}>
            <Icon name="trending-up" />
            Update
          </button>
          <button type="button" className="btn btn--secondary" onClick={onAddTask}>
            <Icon name="plus" />
            Add task
          </button>
          <a href={`#/board?target=project:${project.id}`} className="btn btn--secondary">
            <Icon name="columns-3" />
            Open tasks
          </a>
        </div>
      </div>
    </article>
  )
}
