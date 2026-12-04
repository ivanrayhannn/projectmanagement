import Icon from './Icon.jsx'
import { STATUS } from '../../data/status.js'

// Project health pill: On Track / At Risk / Delayed.
export default function StatusPill({ status }) {
  const meta = STATUS[status]
  return (
    <span className={'status-pill tone-' + status}>
      <Icon name={meta.icon} />
      {meta.label}
    </span>
  )
}
