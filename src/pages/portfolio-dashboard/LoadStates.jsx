import Icon from '../../components/ui/Icon.jsx'

// Loading, error and empty states for the portfolio briefing. The skeleton mirrors the real
// layout (four KPI cards, project table, spotlight with chart) so nothing jumps when data arrives.

function Bar({ w = '100%', h = 12 }) {
  return <span className="skeleton" style={{ width: w, height: h }}></span>
}

export function DashboardSkeleton() {
  return (
    <div className="pf-loading" role="status" aria-live="polite">
      <span className="sr-only">Loading the portfolio…</span>
      <div className="kpi-grid" aria-hidden="true">
        {[0, 1, 2, 3].map(i => (
          <div key={i} className="card kpi">
            <Bar w="45%" h={10} />
            <Bar w="35%" h={28} />
            <Bar h={6} />
            <Bar w="70%" h={10} />
          </div>
        ))}
      </div>
      <div className="pf-board" aria-hidden="true">
        <div className="card pf-projects">
          <div className="panel-head">
            <Bar w="30%" h={18} />
            <Bar w="40%" h={28} />
          </div>
          {[0, 1, 2, 3, 4, 5].map(i => (
            <div key={i} className="pf-skel-row">
              <span className="pf-skel-row__name"><Bar w="80%" h={14} /><Bar w="55%" h={10} /></span>
              <Bar w="72px" h={20} />
              <Bar w="90px" h={10} />
              <Bar w="80px" h={10} />
            </div>
          ))}
        </div>
        <div className="pf-detail">
          <div className="pf-spotlight">
            <Bar w="40%" h={18} />
            <Bar w="70%" h={24} />
            <span className="skeleton pf-skel-chart"></span>
            <Bar h={40} />
          </div>
        </div>
      </div>
    </div>
  )
}

export function LoadError({ message, onRetry }) {
  return (
    <section className="card pf-state pf-state--error" role="alert">
      <Icon name="triangle-alert" />
      <h2 className="card-title">The portfolio could not be loaded</h2>
      <p>{message} Your filters are kept.</p>
      <button type="button" className="btn btn--primary" onClick={onRetry}>
        <Icon name="rotate-ccw" />
        Retry
      </button>
    </section>
  )
}

export function EmptyPortfolio({ onCreate }) {
  return (
    <section className="card pf-state">
      <Icon name="briefcase-business" />
      <h2 className="card-title">No project yet</h2>
      <p>Create a project manually, or route an “Order confirmed” Freshdesk ticket to start one with its code and dates.</p>
      <div className="wrap-row">
        <button type="button" className="btn btn--primary" onClick={onCreate}>
          <Icon name="plus" />
          New project
        </button>
        <a className="btn btn--secondary" href="#/tickets">
          <Icon name="ticket" />
          Open Freshdesk tickets
        </a>
      </div>
    </section>
  )
}
