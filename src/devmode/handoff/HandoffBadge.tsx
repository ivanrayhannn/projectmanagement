import type { HandoffStatus } from './model'
import type { FrameChangeState } from './selectors'

export const STATUS_LABEL: Record<HandoffStatus, string> = { ready: 'Ready for dev', completed: 'Selesai' }

/**
 * Status chip for a handed-off frame. `change` is the T-7 slot: 'changed' adds an
 * "Ada perubahan" chip; 'unknown'/'unchanged' render nothing extra.
 */
export function HandoffBadge({ status, compact, change = 'unknown', changeCompact = compact }: { status: HandoffStatus; compact?: boolean; change?: FrameChangeState; changeCompact?: boolean }) {
  const label = STATUS_LABEL[status]
  return (
    <span className="hf-badges">
      <span className={`hf-badge is-${status}${compact ? ' is-compact' : ''}`} data-testid="handoff-badge" data-status={status} title={label} aria-label={label}>
        {compact ? (status === 'completed' ? '✓' : '</>') : label}
      </span>
      {change === 'changed' && (
        <span className={`hf-badge is-changed${changeCompact ? ' is-compact' : ''}`} data-testid="handoff-changed" title="Ada perubahan sejak ditandai" aria-label="Ada perubahan">
          {changeCompact ? '●' : 'Ada perubahan'}
        </span>
      )}
    </span>
  )
}

export function formatMarkedAt(iso: string | undefined): string {
  if (!iso) return ''
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso
  return d.toLocaleString('id-ID', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })
}
