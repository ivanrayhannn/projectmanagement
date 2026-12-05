import { useState } from 'react'
import Icon from './Icon.jsx'
import Avatar from './Avatar.jsx'
import Tag from './Tag.jsx'
import TargetLink from './TargetLink.jsx'
import { memberById } from '../../data/lookup.js'
import { formatShort, TODAY } from '../../lib/dates.js'
import { setHashParams } from '../../lib/useHashRoute.js'

export const PRIORITY_TONE = { Urgent: 'danger', High: 'warning', Medium: 'info', Low: 'neutral' }

/**
 * Task card for boards and lists: id, priority, title, project/MA link, source ticket, assignee and due date.
 * Clicking the card opens the task panel (?task=<id>). draggable: the board passes it to allow drag and drop.
 */
export default function TaskCard({ task, showAssignee = true, draggable = false }) {
  const [dragging, setDragging] = useState(false)
  const member = memberById[task.assignee]
  const overdue = task.status !== 'done' && task.due < TODAY
  return (
    <article
      className={'task-card' + (dragging ? ' is-dragging' : '')}
      draggable={draggable || undefined}
      onDragStart={draggable ? event => {
        event.dataTransfer.setData('text/plain', task.id)
        event.dataTransfer.effectAllowed = 'move'
        setDragging(true)
      } : undefined}
      onDragEnd={draggable ? () => setDragging(false) : undefined}
    >
      <div className="task-card__top">
        <span className="mono-faint">{task.id}</span>
        <Tag tone={PRIORITY_TONE[task.priority]}>{task.priority}</Tag>
      </div>
      <h3 className="task-card__title">
        <button type="button" className="task-card__open" onClick={() => setHashParams({ task: task.id })}>
          {task.title}
        </button>
      </h3>
      <TargetLink target={task.target} />
      {task.ticketId ? (
        <button type="button" className="link-chip" title="Source Freshdesk ticket" onClick={() => setHashParams({ ticket: task.ticketId })}>
          <Icon name="ticket" />
          <span className="mono-faint">{task.ticketId}</span>
          <span>Ticket ↔ task</span>
        </button>
      ) : null}
      {task.blocker ? (
        <p className="task-card__blocker">
          <Icon name="circle-pause" />
          {task.blocker}
        </p>
      ) : null}
      <div className="task-card__foot">
        {showAssignee ? (
          <span className="task-card__who">
            <Avatar name={member.name} size="sm" />
            {member.name.split(' ')[0]}
          </span>
        ) : <span></span>}
        <span className={'mono-faint' + (overdue ? ' is-overdue' : '')}>
          {task.estimate} h · due {formatShort(task.due)}
        </span>
      </div>
    </article>
  )
}
