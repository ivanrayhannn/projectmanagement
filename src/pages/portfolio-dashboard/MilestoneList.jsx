import { MILESTONES } from '../../data/portfolio.js'
import { formatDate } from '../../lib/dates.js'

// Upcoming portfolio milestones, dot-coloured by project status.
export default function MilestoneList() {
  return (
    <article className="pf-milestones">
      <h3 className="card-title">Next milestones</h3>
      <ul>
        {MILESTONES.map(m => (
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
