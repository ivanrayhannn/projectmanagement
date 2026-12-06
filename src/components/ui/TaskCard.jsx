import { useState } from 'react'
import Icon from './Icon.jsx'
import Avatar from './Avatar.jsx'
import Tag from './Tag.jsx'
import TargetLink from './TargetLink.jsx'
import MoveMenu from './MoveMenu.jsx'
import { memberById } from '../../data/lookup.js'
import { issueType } from '../../data/tasks.js'
import { useDb } from '../../store/db.js'
import { formatShort, TODAY } from '../../lib/dates.js'
import { setHashParams } from '../../lib/useHashRoute.js'

export const PRIORITY_TONE = { Urgent: 'danger', High: 'warning', Medium: 'info', Low: 'neutral' }

/** Drag behaviour shared by the task cards: the card carries its task id; it fades while dragged. */
export function useCardDrag(task, draggable) {
  const [dragging, setDragging] = useState(false)
  if (!draggable) return { dragging: false, props: {} }
  return {
    dragging,
    props: {
      draggable: true,
      onDragStart: event => {
        event.dataTransfer.setData('text/plain', task.id)
        event.dataTransfer.effectAllowed = 'move'
        setDragging(true)
      },
      onDragEnd: () => setDragging(false),
    },
  }
}

/**
 * Task card for boards and lists (PRD Kanban card): type and id, priority, title, labels, sub-tasks,
 * project/MA link, source ticket, assignee and due date. Clicking the card opens the task panel
 * (?task=<id>). draggable: the board passes it to allow drag and drop; `move` ({ targets, onMove })
 * adds the Move to… menu, the way to change column without dragging.
 */
export default function TaskCard({ task, showAssignee = true, draggable = false, open = false, move }) {
  const drag = useCardDrag(task, draggable)
  const db = useDb()
  const member = memberById[task.assignee]
  const overdue = task.status !== 'done' && task.due < TODAY
  const type = issueType(task)
  const subtasks = db.tasks.filter(t => t.parentId === task.id)
  const subtasksDone = subtasks.filter(t => t.status === 'done').length
  return (
    <article className={'task-card' + (drag.dragging ? ' is-dragging' : '') + (open ? ' is-open' : '')} data-task-id={task.id} {...drag.props}>
      <div className="task-card__top">
        <span className="task-card__id mono-faint" title={type.label}>
          <Icon name={type.icon} />
          <span className="sr-only">{type.label} </span>
          {task.id}
        </span>
        <span className="task-card__top-end">
          <Tag tone={PRIORITY_TONE[task.priority]}>{task.priority}</Tag>
          {move ? <MoveMenu task={task} targets={move.targets} onMove={move.onMove} /> : null}
        </span>
      </div>
      <h3 className="task-card__title">
        <button type="button" className="task-card__open" aria-current={open || undefined} onClick={() => setHashParams({ task: task.id })}>
          {task.title}
        </button>
      </h3>
      {task.labels?.length ? (
        <ul className="task-card__labels" aria-label="Labels">
          {task.labels.map(label => <li key={label}>{label}</li>)}
        </ul>
      ) : null}
      <TargetLink target={task.target} />
      {task.parentId ? (
        <span className="task-card__meta mono-faint"><Icon name="list-tree" />Sub-task of {task.parentId}</span>
      ) : null}
      {subtasks.length ? (
        <span className="task-card__meta mono-faint">
          <Icon name="list-checks" />
          {subtasksDone} of {subtasks.length} {subtasks.length === 1 ? 'sub-task' : 'sub-tasks'} done
        </span>
      ) : null}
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
          {task.estimate} h · {overdue ? 'overdue' : 'due'} {formatShort(task.due)}
        </span>
      </div>
    </article>
  )
}
