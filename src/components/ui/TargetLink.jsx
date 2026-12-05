import Icon from './Icon.jsx'
import { describeTarget } from '../../data/lookup.js'

const ICONS = { Project: 'folder-kanban', MA: 'file-badge', Presales: 'briefcase-business' }

// Link to whatever a ticket/task/log is charged to (project, maintenance agreement or presales).
export default function TargetLink({ target }) {
  const info = describeTarget(target)
  if (!info) return <span className="hint">—</span>
  return (
    <a className="link-chip" href={info.href} title={`${info.kind} ${info.code} — ${info.label}`}>
      <Icon name={ICONS[info.kind]} />
      <span className="mono-faint">{info.code}</span>
      <span>{info.label}</span>
    </a>
  )
}
