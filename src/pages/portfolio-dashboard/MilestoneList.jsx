import { MILESTONES } from '../../data/portfolio.js'
import { formatDate } from '../../lib/dates.js'

// Upcoming milestones of the projects in view, dot-coloured by the project's current status.
export default function MilestoneList({ projects }) {
  const byName = new Map(projects.map(p => [p.name, p]))
  const items = MILESTONES.filter(m => byName.has(m.project)).map(m => ({ ...m, status: byName.get(m.project).status }))
  return (
    <article className="pf-milestones">
      <h3 className="card-title">Next milestones</h3>
      {items.length === 0 ? <p className="hint">No upcoming milestones for the projects in view.</p> : null}
      <ul>
        {items.map(m => (
          <li key={`${m.date}-${m.project}-${m.name}`} className="pf-milestone">
            <span className="pf-milestone__date">{formatDate(m.date)}</span>
            <span className="pf-milestone__body">
              <span className="pf-milestone__name">{m.name}</span>
              <span className={'pf-milestone__project tone-' + m.status}>
                <span className="pf-dot" aria-hidden="true"></span>
                <span>{m.project}</span>
              </span>
            </span>
          </li>
        ))}
      </ul>
    </article>
  )
}
