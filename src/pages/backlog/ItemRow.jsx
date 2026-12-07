import Avatar from '../../components/ui/Avatar.jsx'
import Icon from '../../components/ui/Icon.jsx'
import Tag from '../../components/ui/Tag.jsx'
import { PRIORITY_TONE } from '../../components/ui/TaskCard.jsx'
import { memberById } from '../../data/lookup.js'
import { TASK_STATUSES, issueType } from '../../data/tasks.js'

const statusOf = Object.fromEntries(TASK_STATUSES.map(s => [s.id, s]))

export const pointsText = n => `${n} ${n === 1 ? 'pt' : 'pts'}`

/**
 * One backlog or sprint item: type, id and title (a link to the issue), priority, status,
 * assignee and story points. `lead` goes before the type (a drag handle), `tail` after the points
 * (a move menu); `rowProps` are spread on the <li> (drag events, data attributes). With `onEdit`
 * the row gets an Edit button that opens the item's modal; `note` shows under the title.
 */
export default function ItemRow({ task, rank, showStatus = true, lead, tail, className = '', rowProps, onEdit, note }) {
  const type = issueType(task)
  const status = statusOf[task.status]
  const member = memberById[task.assignee]
  return (
    <li className={'bl-item' + (task.status === 'done' ? ' is-done' : '') + (className ? ' ' + className : '')} {...rowProps}>
      {lead}
      {rank != null ? <span className="bl-item__rank"><span className="sr-only">Rank </span>{rank}</span> : null}
      <span className="bl-item__type" title={type.label}>
        <Icon name={type.icon} />
        <span className="sr-only">{type.label}</span>
      </span>
      <span className="bl-item__main">
        <a className="bl-item__title" href={`#/board?task=${task.id}`} draggable={false}>
          <span className="meta-text">{task.id}</span> {task.title}
        </a>
        {task.status === 'pending' && task.blocker ? <span className="hint bl-item__blocker">Blocked: {task.blocker}</span> : null}
        {note}
      </span>
      <span className="bl-item__meta">
        <Tag tone={PRIORITY_TONE[task.priority]}>{task.priority}</Tag>
        {status && showStatus ? <Tag tone={status.tone}>{status.label}</Tag> : null}
        {member ? (
          <span className="bl-item__who" title={member.name}>
            <Avatar name={member.name} size="sm" />
            <span className="bl-item__name">{member.name.split(' ')[0]}</span>
          </span>
        ) : null}
        <span className={'bl-pts' + (task.points == null ? ' bl-pts--none' : '')} title={task.points == null ? 'Not estimated' : `${task.points} story points`}>
          {task.points ?? '–'}
          <span className="sr-only">{task.points == null ? ' not estimated' : ' story points'}</span>
        </span>
        {onEdit ? (
          <button type="button" className="icon-btn bl-edit" onClick={() => onEdit(task.id)} aria-label={`Edit ${task.id}`} title="Edit">
            <Icon name="pencil" />
          </button>
        ) : null}
        {tail}
      </span>
    </li>
  )
}
