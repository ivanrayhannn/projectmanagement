// Project health states. Colours live in ui.css (.tone-*) and map to status tokens.
export const STATUS = {
  'on-track': { label: 'On Track', fg: 'var(--color-positive)', bg: 'var(--color-positive-surface)', icon: 'circle-check' },
  'at-risk': { label: 'At Risk', fg: 'var(--color-warning)', bg: 'var(--color-warning-surface)', icon: 'triangle-alert' },
  delayed: { label: 'Delayed', fg: 'var(--color-danger)', bg: 'var(--color-danger-surface)', icon: 'octagon-alert' },
}

// Severity order used for sorting: most severe first.
export const STATUS_RANK = { delayed: 0, 'at-risk': 1, 'on-track': 2 }
