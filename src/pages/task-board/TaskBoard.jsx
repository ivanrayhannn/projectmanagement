import { useEffect, useRef, useState } from 'react'
import Icon from '../../components/ui/Icon.jsx'
import PageHeader from '../../components/ui/PageHeader.jsx'
import TaskCard from '../../components/ui/TaskCard.jsx'
import CompactTaskCard from '../../components/ui/CompactTaskCard.jsx'
import Segmented from '../../components/ui/Segmented.jsx'
import { FormModal, Field } from '../../components/ui/Modal.jsx'
import NewTaskModal from '../../components/records/NewTaskModal.jsx'
import { TEAM } from '../../data/team.js'
import { describeTarget, parseTargetKey, targetKey } from '../../data/lookup.js'
import { getDb, toast, useDb } from '../../store/db.js'
import { canManageBoard, updateTask } from '../../store/actions.js'
import { boardColumns, wipState } from '../../data/kanban.js'
import { useRole } from '../../lib/permissions.js'
import ColumnSettings from './ColumnSettings.jsx'
import { setHashParams, useHashRoute } from '../../lib/useHashRoute.js'
import { TODAY } from '../../lib/dates.js'
import { setPanelSequence } from '../../lib/panelSequence.js'
import './task-board.css'

/**
 * Route "/board": Kanban Board (Module 6) on the shared mock data: Open → On Progress → Pending → Done.
 * Cards carry type and id, priority, title, labels, sub-tasks, assignee and due date. Filters live in
 * the URL (?assignee=, ?target=, ?cards=compact for the compact card). Cards drag between columns;
 * dropping on Pending asks for the blocker. Clicking a card opens the task panel.
 */
export default function TaskBoard() {
  const db = useDb()
  const { params } = useHashRoute()
  const assignee = params.get('assignee') ?? 'all'
  const target = params.get('target') ?? 'all'
  const compact = params.get('cards') === 'compact'
  const Card = compact ? CompactTaskCard : TaskCard
  const [creating, setCreating] = useState(false)
  const [dropOver, setDropOver] = useState(null)
  const [dragFrom, setDragFrom] = useState(null) // status of the card being dragged
  const [pendingMove, setPendingMove] = useState(null)
  const [managing, setManaging] = useState(false)
  const role = useRole()
  const columns = boardColumns(db.boardColumns)
  const shownColumns = columns.filter(c => !c.hidden)
  const hiddenColumns = columns.filter(c => c.hidden)

  const targets = [...new Map(db.tasks.map(t => [targetKey(t.target), describeTarget(t.target)])).entries()].filter(([, info]) => info)
  const tasks = db.tasks.filter(t => (assignee === 'all' || t.assignee === assignee) && (target === 'all' || targetKey(t.target) === target))
  const fromTickets = tasks.filter(t => t.ticketId).length
  const overdue = tasks.filter(t => t.status !== 'done' && t.due < TODAY).length
  const filtered = assignee !== 'all' || target !== 'all'
  const openId = params.get('task')

  // The panel steps through the cards in the order the board shows them: column by column, top down.
  const order = shownColumns.flatMap(col => tasks.filter(t => t.status === col.status).map(t => t.id))
  const orderKey = order.join(',')
  useEffect(() => setPanelSequence(orderKey ? orderKey.split(',') : []), [orderKey])
  useEffect(() => () => setPanelSequence([]), [])

  // Closing the panel after stepping through cards returns focus to the card last open, not the one
  // first clicked (the dialog would restore that one).
  const lastOpen = useRef(openId)
  useEffect(() => {
    const was = lastOpen.current
    lastOpen.current = openId
    if (!was || openId) return
    requestAnimationFrame(() => {
      const button = document.querySelector(`[data-task-id="${was}"] .task-card__open`)
      button?.focus({ preventScroll: true })
      button?.closest('.task-card')?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
    })
  }, [openId])
  const columnOf = id => columns.find(c => c.status === id)
  // WIP is about the whole column, whatever the filters show.
  const countOf = id => db.tasks.filter(t => t.status === id).length

  function drop(event, statusId) {
    event.preventDefault()
    setDropOver(null)
    const id = event.dataTransfer.getData('text/plain')
    const task = db.tasks.find(t => t.id === id)
    if (!task || task.status === statusId) return
    if (statusId === 'pending') setPendingMove(task)
    else if (updateTask(id, { status: statusId }, `${id} → ${columnOf(statusId).label}`)) warnIfOver(statusId)
  }

  // The move is allowed (WIP is a team agreement, not a lock), but a column pushed past its limit says so.
  function warnIfOver(statusId) {
    const col = columnOf(statusId)
    const count = getDb().tasks.filter(t => t.status === statusId).length
    if (wipState(count, col.wip) === 'over') toast(`${col.label} is now over its WIP limit: ${count} of ${col.wip}`, 'warning')
  }

  return (
    <main className="page">
      <div className="layout-stack">
        <PageHeader
          eyebrow="Delivery · Kanban"
          eyebrowIcon="columns-3"
          title="Kanban Board"
          summary={`${tasks.length} ${tasks.length === 1 ? 'card' : 'cards'}${filtered ? ` of ${db.tasks.length}` : ''} across projects and maintenance agreements · ${overdue} overdue · ${fromTickets} from Freshdesk tickets · drag a card to change its status`}
          actions={
            <button type="button" className="btn btn--primary" onClick={() => setCreating(true)}>
              <Icon name="plus" />
              New task
            </button>
          }
        />

        <div className="tb-filters">
          <label>
            <span className="sr-only">Assignee</span>
            <select className="select-field" value={assignee} onChange={e => setHashParams({ assignee: e.target.value === 'all' ? null : e.target.value })}>
              <option value="all">Everyone</option>
              {TEAM.map(m => <option key={m.id} value={m.id}>{m.name}</option>)}
            </select>
          </label>
          <label>
            <span className="sr-only">Project or MA</span>
            <select className="select-field" value={target} onChange={e => setHashParams({ target: e.target.value === 'all' ? null : e.target.value })}>
              <option value="all">All projects & MAs</option>
              {targets.map(([key, info]) => <option key={key} value={key}>{info.code} · {info.label}</option>)}
            </select>
          </label>
          {filtered ? (
            <button type="button" className="btn btn--ghost btn--sm" onClick={() => setHashParams({ assignee: null, target: null })}>
              <Icon name="x" />
              Clear filters
            </button>
          ) : null}
          <div className="tb-filters__end">
            {canManageBoard(role.id) ? (
              <button type="button" className="btn btn--secondary btn--sm" onClick={() => setManaging(true)}>
                <Icon name="columns-3" />
                Columns & WIP
              </button>
            ) : null}
            <Segmented
              label="Card size"
              options={[{ value: 'detailed', label: 'Detailed' }, { value: 'compact', label: 'Compact' }]}
              value={compact ? 'compact' : 'detailed'}
              onChange={value => setHashParams({ cards: value === 'compact' ? 'compact' : null })}
            />
          </div>
        </div>

        {hiddenColumns.length ? (
          <p className="hint tb-hidden-note">
            Hidden: {hiddenColumns.map(c => `${c.label} (${countOf(c.status)} ${countOf(c.status) === 1 ? 'card' : 'cards'})`).join(', ')}.
            {canManageBoard(role.id) ? ` Show ${hiddenColumns.length === 1 ? 'it' : 'them'} again under Columns & WIP.` : ''}
          </p>
        ) : null}

        <div
          className="tb-board table-scroll"
          style={{ gridTemplateColumns: `repeat(${shownColumns.length}, minmax(250px, 1fr))` }}
          onDragStart={event => {
            const id = event.target.closest?.('[data-task-id]')?.dataset.taskId
            setDragFrom(db.tasks.find(t => t.id === id)?.status ?? null)
          }}
          onDragEnd={() => {
            setDragFrom(null)
            setDropOver(null)
          }}
        >
          {shownColumns.map(col => {
            const items = tasks.filter(t => t.status === col.status)
            const hours = items.reduce((sum, t) => sum + t.estimate, 0)
            const total = countOf(col.status)
            const state = wipState(total, col.wip)
            const over = state === 'over'
            // Dragging a card from another column onto a full one: say what dropping it would do.
            const wouldExceed = dropOver === col.status && dragFrom && dragFrom !== col.status && (state === 'at' || state === 'over')
            return (
              <section
                key={col.status}
                className={'tb-column tone-' + col.tone + (compact ? ' tb-column--compact' : '') + ' wip-' + state + (dropOver === col.status ? ' is-drop-target' : '') + (wouldExceed ? ' is-drop-warn' : '')}
                aria-label={col.wip != null ? `${col.label}, ${total} cards, WIP limit ${col.wip}` : col.label}
                onDragOver={event => {
                  event.preventDefault()
                  setDropOver(col.status)
                }}
                onDragLeave={event => {
                  if (!event.currentTarget.contains(event.relatedTarget)) setDropOver(null)
                }}
                onDrop={event => drop(event, col.status)}
              >
                <h2 className="tb-column__title label-mono">
                  <span>{col.label}</span>
                  <span className="tb-column__meta">
                    {col.wip != null ? <span className="tb-wip" title={`WIP limit ${col.wip}`}>{total} / {col.wip} WIP</span> : items.length}
                    {col.wip != null && filtered ? ` · ${items.length} shown` : ''}
                    {' · '}{hours} h
                  </span>
                </h2>
                {col.wip != null ? (
                  <div className="tb-wip-meter">
                    <span className="tb-wip-meter__bar" aria-hidden="true">
                      <span style={{ width: `${Math.min(100, (total / col.wip) * 100)}%` }} />
                    </span>
                    {state === 'at' ? <span className="tb-wip-badge">At limit</span> : null}
                    {state === 'over' ? <span className="tb-wip-badge">Over by {total - col.wip}</span> : null}
                  </div>
                ) : null}
                {wouldExceed ? (
                  <p className="tb-wip-drop" role="status">
                    <Icon name="triangle-alert" />
                    At the WIP limit: this card would make it {total + 1} of {col.wip}.
                  </p>
                ) : null}
                {over ? (
                  <p className="tb-wip-over">
                    <Icon name="triangle-alert" />
                    Over the WIP limit by {total - col.wip}. Finish work here before starting more.
                  </p>
                ) : null}
                {items.map(task => <Card key={task.id} task={task} draggable open={task.id === openId} />)}
                {items.length === 0 ? <p className="empty">Drop a card here</p> : null}
              </section>
            )
          })}
        </div>
      </div>

      <ColumnSettings
        open={managing}
        onClose={() => setManaging(false)}
        saved={db.boardColumns}
        counts={Object.fromEntries(columns.map(c => [c.status, countOf(c.status)]))}
      />

      <NewTaskModal
        open={creating}
        onClose={() => setCreating(false)}
        initial={{ assignee: assignee !== 'all' ? assignee : undefined, target: target !== 'all' ? parseTargetKey(target) : undefined }}
      />

      <FormModal
        open={Boolean(pendingMove)}
        onClose={() => setPendingMove(null)}
        eyebrow={pendingMove ? `${pendingMove.id} → ${columnOf('pending').label}` : ''}
        title="What is blocking this task?"
        submitLabel={`Move to ${columnOf('pending').label}`}
        onSubmit={values => {
          if (updateTask(pendingMove.id, { status: 'pending', blocker: values.blocker }, `${pendingMove.id} → ${columnOf('pending').label}`)) warnIfOver('pending')
        }}
      >
        <Field label="Blocker" wide hint="Shown on the card until the task moves on">
          <input className="input" name="blocker" required placeholder="e.g. Waiting for client test data" />
        </Field>
      </FormModal>
    </main>
  )
}
