import Icon from '../../components/ui/Icon.jsx'
import StatusPill from '../../components/ui/StatusPill.jsx'

// Up to three off-track projects, worst first; clicking a card loads it in the detail panel.
export default function AttentionList({ projects, onSelect }) {
  return (
    <section className="pf-attention" data-node-id="dashboard.attention">
      <div className="pf-attention__head">
        <h2 className="card-title pf-attention__title">
          <Icon name="radar" />
          Needs attention
        </h2>
        <span className="pf-hint">Sorted by schedule gap</span>
      </div>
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
              <span className="pf-mono-faint">{p.code} · {p.overdue} overdue · go-live {p.target}</span>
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
