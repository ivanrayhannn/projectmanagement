import Icon from './Icon.jsx'
import Avatar from './Avatar.jsx'
import Tag from './Tag.jsx'
import { PRIORITY_TONE, useCardDrag } from './TaskCard.jsx'
import MoveMenu from './MoveMenu.jsx'
import { memberById } from '../../data/lookup.js'
import { issueType } from '../../data/tasks.js'
import { useDb } from '../../store/db.js'
import { formatShort, TODAY } from '../../lib/dates.js'
import { setHashParams } from '../../lib/useHashRoute.js'

const MAX_LABELS = 2

/**
 * Compact task card for a dense board: the PRD card fields in three short rows. Type and id with the
 * priority; the title (two lines at most); then assignee avatar, labels, sub-tasks and due date. A
 * pending card keeps one line saying what it waits for. Clicking opens the task panel (?task=<id>).
 */
export default function CompactTaskCard({ task, draggable = false, open = false, move }) {
  const drag = useCardDrag(task, draggable)
  const db = useDb()
  const member = memberById[task.assignee]
  const type = issueType(task)
  const overdue = task.status !== 'done' && task.due < TODAY
  const subtasks = db.tasks.filter(t => t.parentId === task.id)
  const subtasksDone = subtasks.filter(t => t.status === 'done').length
  const labels = task.labels ?? []
  const more = labels.length - MAX_LABELS

  return (
    <article className={'task-card task-card--compact' + (drag.dragging ? ' is-dragging' : '') + (open ? ' is-open' : '')} data-task-id={task.id} {...drag.props}>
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
      {task.status === 'pending' && task.blocker ? (
        <p className="task-card__waiting" title={task.blocker}>
          <Icon name="circle-pause" />
          {/* Blockers are often written as "Waiting for …" already. */}
          <span>{/^waiting\b/i.test(task.blocker) ? task.blocker : `Waiting: ${task.blocker}`}</span>
        </p>
      ) : null}
      <div className="task-card__row">
        <Avatar name={member.name} size="sm" title={member.name} />
        <span className="sr-only">Assigned to {member.name}.</span>
        {labels.length ? (
          <ul className="task-card__labels" aria-label="Labels">
            {labels.slice(0, MAX_LABELS).map(label => <li key={label}>{label}</li>)}
            {more > 0 ? <li title={labels.slice(MAX_LABELS).join(', ')}>+{more}</li> : null}
          </ul>
        ) : null}
        <span className="task-card__end mono-faint">
          {subtasks.length ? (
            <span className="task-card__meta" title={`${subtasksDone} of ${subtasks.length} sub-tasks done`}>
              <Icon name="list-checks" />
              <span className="sr-only">Sub-tasks done: </span>
              {subtasksDone}/{subtasks.length}
            </span>
          ) : null}
          {task.parentId ? (
            <span className="task-card__meta" title={`Sub-task of ${task.parentId}`}>
              <Icon name="list-tree" />
              <span className="sr-only">Sub-task of </span>
              {task.parentId}
            </span>
          ) : null}
          <span className={overdue ? 'is-overdue' : undefined}>{overdue ? 'Overdue ' : <span className="sr-only">Due </span>}{formatShort(task.due)}</span>
        </span>
      </div>
    </article>
  )
}
