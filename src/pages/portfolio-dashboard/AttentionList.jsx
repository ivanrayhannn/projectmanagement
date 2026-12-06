import Icon from '../../components/ui/Icon.jsx'
import StatusPill from '../../components/ui/StatusPill.jsx'
import { formatDate } from '../../lib/dates.js'

// Up to three off-track projects, worst first; clicking a card loads it in the detail panel.
export default function AttentionList({ projects, inView, onSelect }) {
  return (
    <section className="pf-attention" data-node-id="dashboard.attention">
      <div className="pf-attention__head">
        <h2 className="card-title pf-attention__title">
          <Icon name="radar" />
          Needs attention
        </h2>
        {projects.length ? <span className="hint">Top {projects.length} by schedule gap</span> : null}
      </div>
      {projects.length === 0 ? (
        <p className="empty pf-attention__empty">
          {inView === 0 ? (
            'No projects in view.'
          ) : (
            <>
              <Icon name="circle-check" />
              Every project in view is on track. Projects marked At Risk or Delayed show here, worst schedule gap first.
            </>
          )}
        </p>
      ) : null}
      <div className="pf-attn-grid">
        {projects.map(p => (
          <button
            key={p.id}
            type="button"
            className={'pf-attn-card tone-' + p.status}
            data-node-id={'dashboard.attention.' + p.id}
            onClick={() => onSelect(p.id)}
          >
            <div className="pf-attn-card__top">
              <StatusPill status={p.status} />
              <span className="pf-attn-card__gap">{p.actual - p.plan} pts vs plan</span>
            </div>
            <span className="pf-attn-card__id">
              <strong className="pf-attn-card__name">{p.name}</strong>
              <span className="mono-faint">{p.code} · {p.overdue} overdue · go-live {formatDate(p.target)}</span>
            </span>
            <span className="pf-attn-card__note">{p.note}</span>
            <span className="pf-attn-card__cta">
              Review in briefing
              <Icon name="arrow-right" />
            </span>
          </button>
        ))}
      </div>
    </section>
  )
}
