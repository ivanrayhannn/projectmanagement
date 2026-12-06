import { useEffect, useRef, useState } from 'react'
import Icon from '../../components/ui/Icon.jsx'
import PageHeader from '../../components/ui/PageHeader.jsx'
import TaskCard from '../../components/ui/TaskCard.jsx'
import CompactTaskCard from '../../components/ui/CompactTaskCard.jsx'
import Segmented from '../../components/ui/Segmented.jsx'
import { FormModal, Field } from '../../components/ui/Modal.jsx'
import NewTaskModal from '../../components/records/NewTaskModal.jsx'
import { TASK_STATUSES } from '../../data/tasks.js'
import { TEAM } from '../../data/team.js'
import { describeTarget, parseTargetKey, targetKey } from '../../data/lookup.js'
import { useDb } from '../../store/db.js'
import { updateTask } from '../../store/actions.js'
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
  const [pendingMove, setPendingMove] = useState(null)

  const targets = [...new Map(db.tasks.map(t => [targetKey(t.target), describeTarget(t.target)])).entries()].filter(([, info]) => info)
  const tasks = db.tasks.filter(t => (assignee === 'all' || t.assignee === assignee) && (target === 'all' || targetKey(t.target) === target))
  const fromTickets = tasks.filter(t => t.ticketId).length
  const overdue = tasks.filter(t => t.status !== 'done' && t.due < TODAY).length
  const filtered = assignee !== 'all' || target !== 'all'
  const openId = params.get('task')

  // The panel steps through the cards in the order the board shows them: column by column, top down.
  const order = TASK_STATUSES.flatMap(col => tasks.filter(t => t.status === col.id).map(t => t.id))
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
  const status = id => TASK_STATUSES.find(s => s.id === id)

  function drop(event, statusId) {
    event.preventDefault()
    setDropOver(null)
    const id = event.dataTransfer.getData('text/plain')
    const task = db.tasks.find(t => t.id === id)
    if (!task || task.status === statusId) return
    if (statusId === 'pending') setPendingMove(task)
    else updateTask(id, { status: statusId }, `${id} → ${status(statusId).label}`)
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
            <Segmented
              label="Card size"
              options={[{ value: 'detailed', label: 'Detailed' }, { value: 'compact', label: 'Compact' }]}
              value={compact ? 'compact' : 'detailed'}
              onChange={value => setHashParams({ cards: value === 'compact' ? 'compact' : null })}
            />
          </div>
        </div>

        <div className="tb-board table-scroll">
          {TASK_STATUSES.map(col => {
            const items = tasks.filter(t => t.status === col.id)
            const hours = items.reduce((sum, t) => sum + t.estimate, 0)
            return (
              <section
                key={col.id}
                className={'tb-column tone-' + col.tone + (compact ? ' tb-column--compact' : '') + (dropOver === col.id ? ' is-drop-target' : '')}
                aria-label={col.label}
                onDragOver={event => {
                  event.preventDefault()
                  setDropOver(col.id)
                }}
                onDragLeave={event => {
                  if (!event.currentTarget.contains(event.relatedTarget)) setDropOver(null)
                }}
                onDrop={event => drop(event, col.id)}
              >
                <h2 className="tb-column__title label-mono">
                  <span>{col.label}</span>
                  <span className="tb-column__meta">{items.length} · {hours} h</span>
                </h2>
                {items.map(task => <Card key={task.id} task={task} draggable open={task.id === openId} />)}
                {items.length === 0 ? <p className="empty">Drop a card here</p> : null}
              </section>
            )
          })}
        </div>
      </div>

      <NewTaskModal
        open={creating}
        onClose={() => setCreating(false)}
        initial={{ assignee: assignee !== 'all' ? assignee : undefined, target: target !== 'all' ? parseTargetKey(target) : undefined }}
      />

      <FormModal
        open={Boolean(pendingMove)}
        onClose={() => setPendingMove(null)}
        eyebrow={pendingMove ? `${pendingMove.id} → Pending` : ''}
        title="What is blocking this task?"
        submitLabel="Move to Pending"
        onSubmit={values => updateTask(pendingMove.id, { status: 'pending', blocker: values.blocker }, `${pendingMove.id} → Pending`)}
      >
        <Field label="Blocker" wide hint="Shown on the card until the task moves on">
          <input className="input" name="blocker" required placeholder="e.g. Waiting for client test data" />
        </Field>
      </FormModal>
    </main>
  )
}
