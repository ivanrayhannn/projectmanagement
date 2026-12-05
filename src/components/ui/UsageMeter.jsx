import ProgressBar from './ProgressBar.jsx'

// Quota usage: "Quota & usage" label, used/quota figures, percentage and a toned bar (≥80% warning, ≥95% danger).
export function usageTone(pct) {
  if (pct >= 95) return 'var(--color-danger)'
  if (pct >= 80) return 'var(--color-warning)'
  return 'var(--color-positive)'
}

export default function UsageMeter({ used, quota, unit, label = 'Quota & usage' }) {
  const pct = quota ? Math.round((used / quota) * 100) : 0
  return (
    <div className="usage">
      <div className="usage__head">
        <span className="usage__label">{label}</span>
        <span className="usage__pct" style={{ color: usageTone(pct) }}>{pct}%</span>
      </div>
      <ProgressBar value={pct} tone={usageTone(pct)} />
      <span className="mono-faint">{used} / {quota} {unit} used · {Math.max(quota - used, 0)} left</span>
    </div>
  )
}
