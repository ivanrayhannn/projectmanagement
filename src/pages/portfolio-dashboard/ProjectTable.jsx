import Icon from '../../components/ui/Icon.jsx'
import StatusPill from '../../components/ui/StatusPill.jsx'
import ProgressBar from '../../components/ui/ProgressBar.jsx'
import Avatar from '../../components/ui/Avatar.jsx'
import Segmented from '../../components/ui/Segmented.jsx'
import { STATUS } from '../../data/status.js'
import { PROJECT_CATEGORIES } from '../../data/portfolio.js'
import { formatDate } from '../../lib/dates.js'

function SortHeader({ label, sortKey, sort, onSort, className }) {
  const state = sort.key === sortKey ? (sort.dir === 'asc' ? 'ascending' : 'descending') : 'none'
  return (
    <th scope="col" className={['label-mono', className].filter(Boolean).join(' ')} aria-sort={state}>
      <button type="button" className="sort-btn" onClick={() => onSort(sortKey)}>
        {label}
        <Icon name={state === 'ascending' ? 'arrow-up' : state === 'descending' ? 'arrow-down' : 'arrow-up-down'} />
      </button>
    </th>
  )
}

// Spoken form of the plan gap shown as ▼13 / ▲2.
function gapLabel(p) {
  const gap = p.actual - p.plan
  if (gap === 0) return `on plan (${p.plan}%)`
  return `${Math.abs(gap)} ${Math.abs(gap) === 1 ? 'point' : 'points'} ${gap < 0 ? 'behind' : 'ahead of'} plan (${p.plan}%)`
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
export default function ProjectTable({ rows, selectedId, onSelect, sort, onSort, category, onCategory, categoryOptions }) {
  return (
    <section className="card pf-projects" data-node-id="dashboard.projects">
      <div className="panel-head">
        <div className="panel-head__text">
          <h2 className="card-title">Projects</h2>
          <span className="hint">Select a row to load its S-curve and actions</span>
        </div>
        <Segmented label="Project category" options={categoryOptions} value={category} onChange={onCategory} />
      </div>

      <div className="table-scroll pf-table-scroll">
        <table className="data-table pf-table">
          <caption className="sr-only">Portfolio projects with status, progress, owner and go-live target</caption>
          <thead>
            <tr>
              <SortHeader label="Project" sortKey="name" sort={sort} onSort={onSort} />
              <SortHeader label="Status" sortKey="status" sort={sort} onSort={onSort} />
              <SortHeader label="Progress" sortKey="progress" sort={sort} onSort={onSort} />
              <th scope="col" className="label-mono pf-col-pic">PIC</th>
              <SortHeader label="Go-live" sortKey="target" sort={sort} onSort={onSort} className="pf-col-target" />
              <SortHeader label="Overdue" sortKey="overdue" sort={sort} onSort={onSort} className="pf-col-overdue num" />
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 ? (
              <tr><td colSpan={6} className="empty">No projects in this category.</td></tr>
            ) : null}
            {rows.map(p => {
              const active = p.id === selectedId
              const behind = p.actual < p.plan
              return (
                <tr
                  key={p.id}
                  className="data-row"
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
                      <span className="mono-faint">{p.code} · {PROJECT_CATEGORIES[p.category].short} · {p.method} · {p.tasks} tasks</span>
                    </span>
                  </td>
                  <td><StatusPill status={p.status} /></td>
                  <td className="pf-progress-cell">
                    <span className="pf-progress">
                      <span className="pf-progress__nums">
                        <strong>{p.actual}%</strong>
                        <span className="pf-progress__delta" style={{ color: behind ? 'var(--color-danger)' : 'var(--color-positive)' }} title={`Plan ${p.plan}%`}>
                          <span aria-hidden="true">{p.actual === p.plan ? '=' : behind ? '▼' : '▲'}{Math.abs(p.actual - p.plan) || ''}</span>
                          <span className="sr-only">{gapLabel(p)}</span>
                        </span>
                      </span>
                      <ProgressBar value={p.actual} tone={STATUS[p.status].fg} />
                    </span>
                  </td>
                  <td className="pf-col-pic">
                    <Avatar name={p.pic} size="sm" title={p.pic} />
                    <span className="sr-only">{p.pic}</span>
                  </td>
                  <td className="pf-target pf-col-target">{formatDate(p.target)}</td>
                  <td className="pf-overdue pf-col-overdue num">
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
