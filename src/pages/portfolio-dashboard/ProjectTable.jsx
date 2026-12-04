import Icon from '../../components/ui/Icon.jsx'
import StatusPill from '../../components/ui/StatusPill.jsx'
import ProgressBar from '../../components/ui/ProgressBar.jsx'
import Avatar from '../../components/ui/Avatar.jsx'
import { STATUS } from '../../data/status.js'

function SortHeader({ label, sortKey, sort, onSort, className }) {
  const state = sort.key === sortKey ? (sort.dir === 'asc' ? 'ascending' : 'descending') : 'none'
  return (
    <th scope="col" className={['label-mono', className].filter(Boolean).join(' ')} aria-sort={state}>
      <button type="button" className="pf-sort" onClick={() => onSort(sortKey)}>
        {label}
        <Icon name="arrow-up-down" />
      </button>
    </th>
  )
}

function overdueTone(overdue) {
  if (overdue > 10) return 'var(--color-danger)'
  if (overdue > 3) return 'var(--color-warning)'
  return 'var(--color-text-muted)'
}

/**
 * Sortable portfolio table. Clicking a row (or the project name) selects it and drives
 * the detail column. PIC and Overdue hide between 1180px and 1359px.
 */
export default function ProjectTable({ rows, selectedId, onSelect, sort, onSort }) {
  return (
    <section className="card pf-projects" data-node-id="dashboard.projects">
      <div className="pf-panel-head">
        <div className="pf-panel-head__text">
          <h2 className="card-title">Projects</h2>
          <span className="pf-hint">Select a row to load its S-curve and actions</span>
        </div>
        <span className="meta-chip">
          <Icon name="filter" />
          All owners
        </span>
      </div>

      <div className="pf-scroll">
        <table className="pf-table">
          <caption className="sr-only">Portfolio projects with status, progress, owner and go-live target</caption>
          <thead>
            <tr>
              <SortHeader label="Project" sortKey="name" sort={sort} onSort={onSort} />
              <SortHeader label="Status" sortKey="status" sort={sort} onSort={onSort} />
              <SortHeader label="Progress" sortKey="progress" sort={sort} onSort={onSort} />
              <th scope="col" className="label-mono pf-col-pic">PIC</th>
              <SortHeader label="Go-live" sortKey="target" sort={sort} onSort={onSort} className="pf-col-target" />
              <SortHeader label="Overdue" sortKey="overdue" sort={sort} onSort={onSort} className="pf-col-overdue" />
            </tr>
          </thead>
          <tbody>
            {rows.map(p => {
              const active = p.id === selectedId
              const behind = p.actual < p.plan
              return (
                <tr
                  key={p.id}
                  className="pf-row"
                  data-node-id={'dashboard.project.' + p.id}
                  aria-current={active ? 'true' : undefined}
                  onClick={() => onSelect(p.id)}
                >
                  <td>
                    <span className="pf-project-cell">
                      <span className="pf-project-cell__line">
                        <button
                          type="button"
                          className="pf-project-name"
                          aria-label={'Open project details for ' + p.name}
                          onClick={event => {
                            event.stopPropagation()
                            onSelect(p.id)
                          }}
                        >
                          {p.name}
                        </button>
                        {active ? <span className="pf-viewing-tag" aria-hidden="true">VIEWING</span> : null}
                      </span>
                      <span className="pf-mono-faint">{p.code} · {p.method} · {p.tasks} tasks</span>
                    </span>
                  </td>
                  <td><StatusPill status={p.status} /></td>
                  <td className="pf-progress-cell">
                    <span className="pf-progress">
                      <span className="pf-progress__nums">
                        <strong>{p.actual}%</strong>
                        <span className="pf-progress__delta" style={{ color: behind ? 'var(--color-danger)' : 'var(--color-positive)' }}>
                          {behind ? '▼' : '▲'}{Math.abs(p.actual - p.plan)}
                        </span>
                      </span>
                      <ProgressBar value={p.actual} tone={STATUS[p.status].fg} />
                    </span>
                  </td>
                  <td className="pf-col-pic">
                    <Avatar name={p.pic} size="sm" title={p.pic} />
                    <span className="sr-only">{p.pic}</span>
                  </td>
                  <td className="pf-target pf-col-target">{p.target}</td>
                  <td className="pf-overdue pf-col-overdue">
                    <span
                      className="pf-overdue__value"
                      style={{ color: overdueTone(p.overdue), fontWeight: p.overdue > 10 ? 600 : 400 }}
                    >
                      {p.overdue}
                      {p.overdue > 3 ? <Icon name="triangle-alert" /> : null}
                    </span>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </section>
  )
}
