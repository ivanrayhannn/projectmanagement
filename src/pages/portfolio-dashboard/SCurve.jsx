import { PERIODS, TODAY_INDEX } from '../../data/portfolio.js'

const W = 520
const H = 200
const PAD = { left: 34, right: 12, top: 12, bottom: 30 }
const TICKS = [0, 25, 50, 75, 100]

/**
 * Cumulative S-curve, plan (dashed, linear baseline to `plan` %) vs actual (solid, `values`),
 * with a TODAY marker and an accessible data table fallback.
 */
export default function SCurve({ values, plan }) {
  const n = PERIODS.length
  const planAt = i => Math.round((plan * (i + 1)) / n)
  const series = Array.isArray(values) && values.length === n ? values : PERIODS.map((_, i) => planAt(i))

  const plotW = W - PAD.left - PAD.right
  const plotH = H - PAD.top - PAD.bottom
  const x = i => PAD.left + (i * plotW) / (n - 1)
  const y = v => PAD.top + plotH - (v / 100) * plotH

  const planPts = PERIODS.map((_, i) => x(i) + ',' + y(planAt(i))).join(' ')
  const actualPts = series.map((v, i) => x(i) + ',' + y(v)).join(' ')
  const areaPts = actualPts + ' ' + x(TODAY_INDEX) + ',' + y(0) + ' ' + x(0) + ',' + y(0)
  const total = series[TODAY_INDEX]

  return (
    <figure className="pf-scurve" data-node-id="dashboard.scurve">
      <svg
        className="pf-scurve__chart"
        viewBox={`0 0 ${W} ${H}`}
        role="img"
        aria-label={`S-curve plan vs actual, cumulative percent complete over ten weeks. Week ${TODAY_INDEX + 1} plan ${plan} percent, actual ${total} percent.`}
      >
        <defs>
          <linearGradient id="pf-actual-fill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--color-accent)" stopOpacity="0.22" />
            <stop offset="100%" stopColor="var(--color-accent)" stopOpacity="0" />
          </linearGradient>
        </defs>
        {TICKS.map(t => (
          <g key={t}>
            <line x1={PAD.left} y1={y(t)} x2={W - PAD.right} y2={y(t)} stroke="var(--color-border)" strokeWidth="1" />
            <text x={PAD.left - 8} y={y(t) + 4} textAnchor="end" fill="var(--color-text-faint)" fontSize="11" fontFamily="var(--font-mono)">{t}</text>
          </g>
        ))}
        <polygon points={areaPts} fill="url(#pf-actual-fill)" />
        <polyline points={planPts} fill="none" stroke="var(--color-text-faint)" strokeWidth="1.5" strokeDasharray="5 4" strokeLinecap="round" />
        <polyline points={actualPts} fill="none" stroke="var(--color-accent)" strokeWidth="2.25" strokeLinecap="round" strokeLinejoin="round" />
        <line x1={x(TODAY_INDEX)} y1={PAD.top} x2={x(TODAY_INDEX)} y2={y(0)} stroke="var(--color-warning)" strokeWidth="1" strokeDasharray="3 3" />
        <text x={x(TODAY_INDEX) + 4} y={PAD.top + 10} fill="var(--color-warning)" fontSize="10" fontFamily="var(--font-mono)">TODAY</text>
        {series.map((v, i) => (
          <circle
            key={PERIODS[i]}
            cx={x(i)}
            cy={y(v)}
            r={i === TODAY_INDEX ? 4 : 2.4}
            fill={i === TODAY_INDEX ? 'var(--color-warning)' : 'var(--color-accent)'}
            stroke="var(--color-surface)"
            strokeWidth="1.5"
          />
        ))}
        {PERIODS.map((p, i) => (
          <text key={p} x={x(i)} y={H - 8} textAnchor="middle" fill="var(--color-text-faint)" fontSize="10" fontFamily="var(--font-mono)">{p}</text>
        ))}
      </svg>

      <figcaption className="pf-scurve__legend">
        <span className="pf-scurve__key">
          <svg width="22" height="8" aria-hidden="true"><line x1="0" y1="4" x2="22" y2="4" stroke="var(--color-text-faint)" strokeWidth="1.5" strokeDasharray="5 4" /></svg>
          Plan (baseline v2)
        </span>
        <span className="pf-scurve__key">
          <svg width="22" height="8" aria-hidden="true"><line x1="0" y1="4" x2="22" y2="4" stroke="var(--color-accent)" strokeWidth="2.25" /></svg>
          Actual
        </span>
        <span className="pf-scurve__total">{total}% cumulative</span>
      </figcaption>

      <details className="pf-scurve__data">
        <summary>View chart data</summary>
        <div className="table-scroll">
          <table className="chart-data-table">
            <caption>Cumulative percent complete by week</caption>
            <thead>
              <tr>
                <th scope="col">Week</th>
                {PERIODS.map(p => <th key={p} scope="col">{p}</th>)}
              </tr>
            </thead>
            <tbody>
              <tr>
                <th scope="row">Plan</th>
                {PERIODS.map((p, i) => <td key={p}>{planAt(i)}</td>)}
              </tr>
              <tr>
                <th scope="row">Actual</th>
                {series.map((v, i) => <td key={PERIODS[i]} className={i === TODAY_INDEX ? 'is-today' : undefined}>{v}</td>)}
              </tr>
            </tbody>
          </table>
        </div>
      </details>
    </figure>
  )
}
