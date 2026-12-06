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
import { SWIMLANES, boardColumns, laneOf, lanesFor, wipState } from '../../data/kanban.js'
import { useRole } from '../../lib/permissions.js'
import ColumnSettings from './ColumnSettings.jsx'
import { setHashParams, useHashRoute } from '../../lib/useHashRoute.js'
import { TODAY } from '../../lib/dates.js'
import { setPanelSequence } from '../../lib/panelSequence.js'
import { mockMode, useMockLoad } from '../../lib/mockApi.js'
import './task-board.css'

/**
 * Route "/board": Kanban Board (Module 6) on the shared mock data: Open → On Progress → Pending → Done.
 * Cards carry type and id, priority, title, labels, sub-tasks, assignee and due date. Filters live in
 * the URL (?assignee=, ?target=, ?cards=compact for the compact card, ?lanes=assignee|module|priority
 * for swimlanes). Cards drag between columns, inside their own lane; dropping on Pending asks for the
 * blocker. Clicking a card opens the task panel. The cards load through the stub API: a skeleton
 * board, then the cards, or an error with Retry; ?mock=empty shows the board with no task.
 */

// Placeholder board while the cards load: the columns with a few card outlines each.
function BoardSkeleton({ columns, compact }) {
  const per = [3, 2, 2, 1]
  return (
    <div className="tb-board tb-skeleton" role="status" style={{ gridTemplateColumns: `repeat(${columns.length}, minmax(250px, 1fr))` }}>
      <span className="sr-only">Loading the board…</span>
      {columns.map((col, i) => (
        <div key={col.status} className={'tb-column tone-' + col.tone + (compact ? ' tb-column--compact' : '')} aria-hidden="true">
          <span className="tb-column__title label-sm">
            <span>{col.label}</span>
            <span className="skeleton" style={{ width: 56, height: 12 }}></span>
          </span>
          {Array.from({ length: per[i % per.length] }, (_, j) => (
            <div key={j} className="task-card tb-skeleton__card">
              <span className="skeleton" style={{ width: 72, height: 12 }}></span>
              <span className="skeleton" style={{ width: '85%', height: 16 }}></span>
              {compact ? null : <span className="skeleton" style={{ width: '55%', height: 16 }}></span>}
              <span className="skeleton" style={{ width: '45%', height: 12 }}></span>
            </div>
          ))}
        </div>
      ))}
    </div>
  )
}

// Column head: name, cards against the WIP limit, the WIP meter, and the notes when it is full.
function ColumnHead({ col, items, total, filtered, warn }) {
  const hours = items.reduce((sum, t) => sum + t.estimate, 0)
  const state = wipState(total, col.wip)
  return (
    <>
      <h2 className="tb-column__title label-sm">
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
      {warn ? (
        <p className="tb-wip-drop" role="status">
          <Icon name="triangle-alert" />
          At the WIP limit: this card would make it {total + 1} of {col.wip}.
        </p>
      ) : null}
      {state === 'over' ? (
        <p className="tb-wip-over">
          <Icon name="triangle-alert" />
          Over the WIP limit by {total - col.wip}. Finish work here before starting more.
        </p>
      ) : null}
    </>
  )
}

// One swimlane: a heading row across the board that folds the lane, then one cell per column.
function Lane({ lane, count, collapsed, onToggle, children }) {
  const id = `lane-${lane.id}`
  return (
    <>
      <div className="tb-lane__head">
        <h3 className="tb-lane__title">
          <button type="button" className="tb-lane__toggle" aria-expanded={!collapsed} aria-controls={collapsed ? undefined : id} onClick={onToggle}>
            <Icon name={collapsed ? 'chevron-right' : 'chevron-down'} />
            <span className="tb-lane__name">{lane.label}</span>
            {lane.detail ? <span className="meta-text">{lane.detail}</span> : null}
            <span className="tb-lane__count meta-text">{count} {count === 1 ? 'card' : 'cards'}</span>
          </button>
        </h3>
      </div>
      {collapsed ? null : <div id={id} className="tb-lane__row" role="group" aria-label={lane.label}>{children}</div>}
    </>
  )
}
export default function TaskBoard() {
  const db = useDb()
  const { params } = useHashRoute()
  const assignee = params.get('assignee') ?? 'all'
  const target = params.get('target') ?? 'all'
  const compact = params.get('cards') === 'compact'
  const Card = compact ? CompactTaskCard : TaskCard
  const [creating, setCreating] = useState(false)
  const [dropOver, setDropOver] = useState(null)
  const [dragFrom, setDragFrom] = useState(null) // { status, lane } of the card being dragged
  const [collapsed, setCollapsed] = useState(() => new Set())
  const [pendingMove, setPendingMove] = useState(null)
  const [managing, setManaging] = useState(false)
  const role = useRole()
  const mock = mockMode(params)
  const load = useMockLoad('board', mock)
  const ready = load.status === 'ready'
  const allTasks = mock === 'empty' ? [] : db.tasks
  // Retry and Clear filters remove their own button: focus goes to the board area, and a retry that
  // works is announced.
  const area = useRef(null)
  const [retried, setRetried] = useState(false)
  const retry = () => {
    setRetried(true)
    load.retry()
    area.current?.focus()
  }
  const columns = boardColumns(db.boardColumns)
  const shownColumns = columns.filter(c => !c.hidden)
  const hiddenColumns = columns.filter(c => c.hidden)

  const targets = [...new Map(allTasks.map(t => [targetKey(t.target), describeTarget(t.target)])).entries()].filter(([, info]) => info)
  const tasks = allTasks.filter(t => (assignee === 'all' || t.assignee === assignee) && (target === 'all' || targetKey(t.target) === target))
  const fromTickets = tasks.filter(t => t.ticketId).length
  const overdue = tasks.filter(t => t.status !== 'done' && t.due < TODAY).length
  const filtered = assignee !== 'all' || target !== 'all'
  const who = TEAM.find(m => m.id === assignee)?.name
  const where = targets.find(([key]) => key === target)?.[1]?.code
  const noMatch = who && where ? `${who} has no task in ${where}.` : who ? `${who} has no task on the board.` : where ? `${where} has no task on the board.` : ''
  const openId = params.get('task')
  const lanesBy = SWIMLANES.some(l => l.value === params.get('lanes')) ? params.get('lanes') : 'none'
  const lanes = lanesBy === 'none' ? [] : lanesFor(lanesBy, tasks, db, TEAM)
  const toggleLane = id => setCollapsed(set => {
    const next = new Set(set)
    const key = `${lanesBy}:${id}`
    if (next.has(key)) next.delete(key)
    else next.add(key)
    return next
  })

  // The panel steps through the cards in the order the board shows them: column by column, top down;
  // with swimlanes lane by lane (folded lanes skipped).
  const inColumns = list => shownColumns.flatMap(col => list.filter(t => t.status === col.status).map(t => t.id))
  const order = lanesBy === 'none'
    ? inColumns(tasks)
    : lanes.filter(lane => !collapsed.has(`${lanesBy}:${lane.id}`)).flatMap(lane => inColumns(tasks.filter(t => laneOf(lanesBy, t, db) === lane.id)))
  const orderKey = ready ? order.join(',') : ''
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
  const countOf = id => allTasks.filter(t => t.status === id).length

  // Drag and drop. With swimlanes a card moves between columns inside its own lane; other lanes do
  // not take it (the lane is the card's assignee, module or priority, which a drop does not change).
  const cellKey = (lane, status) => `${lane ?? ''}|${status}`
  const startDrag = event => {
    const id = event.target.closest?.('[data-task-id]')?.dataset.taskId
    const task = db.tasks.find(t => t.id === id)
    setDragFrom(task ? { status: task.status, lane: lanesBy === 'none' ? null : laneOf(lanesBy, task, db) } : null)
  }
  const endDrag = () => {
    setDragFrom(null)
    setDropOver(null)
  }
  const dropProps = (lane, status) => ({
    onDragOver: event => {
      if (dragFrom && lane !== null && dragFrom.lane !== lane) return
      event.preventDefault()
      setDropOver(cellKey(lane, status))
    },
    onDragLeave: event => {
      if (!event.currentTarget.contains(event.relatedTarget)) setDropOver(null)
    },
    onDrop: event => drop(event, status),
  })
  // Dragging a card from another column onto a full one: say what dropping it would do.
  const wouldExceed = (col, key) => {
    if (dropOver !== key || !dragFrom || dragFrom.status === col.status) return false
    const state = wipState(countOf(col.status), col.wip)
    return state === 'at' || state === 'over'
  }

  function drop(event, statusId) {
    event.preventDefault()
    setDropOver(null)
    const id = event.dataTransfer.getData('text/plain')
    const task = db.tasks.find(t => t.id === id)
    if (task) requestMove(task, statusId, false)
  }

  // One way to move a card, whether dragged or chosen from its Move to… menu: Pending asks for the
  // blocker first; a column pushed past its WIP limit says so. From the menu, focus follows the card
  // to its new column (its Move button), so keyboard users keep their place.
  function requestMove(task, statusId, fromMenu) {
    if (task.status === statusId) return
    if (statusId === 'pending') {
      setPendingMove({ task, fromMenu })
      return
    }
    if (updateTask(task.id, { status: statusId }, `${task.id} → ${columnOf(statusId).label}`)) warnIfOver(statusId)
    if (fromMenu) refocus(task.id)
  }

  const refocus = id => requestAnimationFrame(() => {
    const target = document.querySelector(`[data-task-id="${id}"] .task-card__move`)
    target?.focus({ preventScroll: true })
    target?.closest('.task-card')?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  })

  // The Move to… choices of a card: the other columns on the board, with a note when one is full.
  const moveFor = task => ({
    targets: shownColumns.filter(c => c.status !== task.status).map(c => {
      const count = countOf(c.status)
      const state = wipState(count, c.wip)
      return { status: c.status, label: c.label, note: state === 'at' ? `At WIP limit (${count} of ${c.wip})` : state === 'over' ? `Over WIP limit (${count} of ${c.wip})` : null }
    }),
    onMove: status => requestMove(task, status, true),
  })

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
          summary={load.status === 'loading' ? 'Loading cards…'
            : load.status === 'error' ? 'Cards not loaded'
              : !allTasks.length ? 'No cards yet: tasks from projects, maintenance agreements and Freshdesk tickets show here'
                : `${tasks.length} ${tasks.length === 1 ? 'card' : 'cards'}${filtered ? ` of ${allTasks.length}` : ''} · ${overdue} overdue · ${fromTickets} from Freshdesk tickets. Drag a card, or use its arrow button, to change its status.`}
          actions={
            <>
              {ready && canManageBoard(role.id) ? (
                <button type="button" className="btn btn--secondary" onClick={() => setManaging(true)}>
                  <Icon name="columns-3" />
                  Columns & WIP
                </button>
              ) : null}
              <button type="button" className="btn btn--primary" onClick={() => setCreating(true)}>
                <Icon name="plus" />
                New task
              </button>
            </>
          }
        />

        <div className="tb-toolbar">
          <div className="tb-toolbar__group" role="group" aria-label="Filter cards">
            <label className="tb-field">
              <span className="label-sm">Assignee</span>
              <select className="select-field" value={assignee} onChange={e => setHashParams({ assignee: e.target.value === 'all' ? null : e.target.value })}>
                <option value="all">Everyone</option>
                {TEAM.map(m => <option key={m.id} value={m.id}>{m.name}</option>)}
              </select>
            </label>
            <label className="tb-field tb-field--wide">
              <span className="label-sm">Project or MA</span>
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
          </div>
          <div className="tb-toolbar__group" role="group" aria-label="View">
            <label className="tb-field">
              <span className="label-sm">Swimlanes</span>
              <select className="select-field" value={lanesBy} onChange={e => setHashParams({ lanes: e.target.value === 'none' ? null : e.target.value })}>
                {SWIMLANES.map(l => <option key={l.value} value={l.value}>{l.value === 'none' ? 'None' : `By ${l.label.toLowerCase()}`}</option>)}
              </select>
            </label>
            <div className="tb-field">
              <span className="label-sm" aria-hidden="true">Cards</span>
              <Segmented
                label="Card size"
                options={[{ value: 'detailed', label: 'Detailed' }, { value: 'compact', label: 'Compact' }]}
                value={compact ? 'compact' : 'detailed'}
                onChange={value => setHashParams({ cards: value === 'compact' ? 'compact' : null })}
              />
            </div>
          </div>
        </div>

        {ready && allTasks.length && hiddenColumns.length ? (
          <p className="hint tb-hidden-note">
            Hidden: {hiddenColumns.map(c => `${c.label} (${countOf(c.status)} ${countOf(c.status) === 1 ? 'card' : 'cards'})`).join(', ')}.
            {canManageBoard(role.id) ? ` Show ${hiddenColumns.length === 1 ? 'it' : 'them'} again under Columns & WIP.` : ''}
          </p>
        ) : null}

        <div className="tb-area" ref={area} tabIndex={-1} role="region" aria-label="Cards">
        <span className="sr-only" role="status">
          {retried && ready ? `Board loaded: ${tasks.length} ${tasks.length === 1 ? 'card' : 'cards'}.` : ''}
        </span>
        {load.status === 'loading' ? <BoardSkeleton columns={shownColumns} compact={compact} /> : null}
        {load.status === 'error' ? (
          <div className="tb-state tb-state--error" role="alert">
            <Icon name="triangle-alert" />
            <p><strong>The board could not be loaded.</strong> {load.error}</p>
            <button type="button" className="btn btn--primary btn--sm" onClick={retry}>
              <Icon name="rotate-ccw" />
              Retry
            </button>
          </div>
        ) : null}
        {!ready ? null : !allTasks.length ? (
          <div className="tb-state">
            <Icon name="columns-3" />
            <p><strong>No cards yet.</strong> Each task becomes a card here, from Open to Done.</p>
            <p className="hint">Create a task for a project or maintenance agreement, or turn a Freshdesk ticket into one.</p>
            <div className="wrap-row">
              <button type="button" className="btn btn--primary btn--sm" onClick={() => setCreating(true)}>
                <Icon name="plus" />
                New task
              </button>
              <a className="btn btn--secondary btn--sm" href="#/tickets">
                <Icon name="ticket" />
                Open Freshdesk Tickets
              </a>
            </div>
          </div>
        ) : !tasks.length ? (
          <div className="tb-state">
            <Icon name="filter" />
            <p><strong>No cards match these filters.</strong> {noMatch}</p>
            <div className="wrap-row">
              <button type="button" className="btn btn--primary btn--sm" onClick={() => { setHashParams({ assignee: null, target: null }); area.current?.focus() }}>
                <Icon name="x" />
                Clear filters
              </button>
              <button type="button" className="btn btn--secondary btn--sm" onClick={() => setCreating(true)}>
                <Icon name="plus" />
                New task
              </button>
            </div>
          </div>
        ) : lanesBy === 'none' ? (
          <div
            className="tb-board table-scroll"
            style={{ gridTemplateColumns: `repeat(${shownColumns.length}, minmax(250px, 1fr))` }}
            onDragStart={startDrag}
            onDragEnd={endDrag}
          >
            {shownColumns.map(col => {
              const items = tasks.filter(t => t.status === col.status)
              const total = countOf(col.status)
              const state = wipState(total, col.wip)
              const key = cellKey(null, col.status)
              const warn = wouldExceed(col, key)
              return (
                <section
                  key={col.status}
                  className={'tb-column tone-' + col.tone + (compact ? ' tb-column--compact' : '') + ' wip-' + state + (dropOver === key ? ' is-drop-target' : '') + (warn ? ' is-drop-warn' : '')}
                  aria-label={col.wip != null ? `${col.label}, ${total} cards, WIP limit ${col.wip}` : col.label}
                  {...dropProps(null, col.status)}
                >
                  <ColumnHead col={col} items={items} total={total} filtered={filtered} warn={warn} />
                  {items.map(task => <Card key={task.id} task={task} draggable open={task.id === openId} move={moveFor(task)} />)}
                  {items.length === 0 ? <p className="empty">{dragFrom ? 'Drop a card here' : filtered ? 'No card here matches the filters' : 'No cards'}</p> : null}
                </section>
              )
            })}
          </div>
        ) : (
          <div className="tb-lanes table-scroll" onDragStart={startDrag} onDragEnd={endDrag}>
            <div className="tb-lanes__grid" style={{ gridTemplateColumns: `repeat(${shownColumns.length}, minmax(250px, 1fr))` }}>
              {shownColumns.map(col => {
                const total = countOf(col.status)
                return (
                  <div key={col.status} className={'tb-column tb-column--head tone-' + col.tone + ' wip-' + wipState(total, col.wip)}>
                    <ColumnHead col={col} items={tasks.filter(t => t.status === col.status)} total={total} filtered={filtered} warn={lanes.some(lane => wouldExceed(col, cellKey(lane.id, col.status)))} />
                  </div>
                )
              })}
              {lanes.map(lane => {
                const laneTasks = tasks.filter(t => laneOf(lanesBy, t, db) === lane.id)
                const isCollapsed = collapsed.has(`${lanesBy}:${lane.id}`)
                return (
                  <Lane key={lane.id} lane={lane} count={laneTasks.length} collapsed={isCollapsed} onToggle={() => toggleLane(lane.id)}>
                    {shownColumns.map(col => {
                      const items = laneTasks.filter(t => t.status === col.status)
                      const key = cellKey(lane.id, col.status)
                      return (
                        <section
                          key={col.status}
                          className={'tb-cell tone-' + col.tone + (compact ? ' tb-cell--compact' : '') + (items.length ? '' : ' is-empty') + (dropOver === key ? ' is-drop-target' : '') + (wouldExceed(col, key) ? ' is-drop-warn' : '')}
                          aria-label={`${lane.label}, ${col.label}: ${items.length} ${items.length === 1 ? 'card' : 'cards'}`}
                          {...dropProps(lane.id, col.status)}
                        >
                          {items.map(task => <Card key={task.id} task={task} draggable open={task.id === openId} move={moveFor(task)} />)}
                        </section>
                      )
                    })}
                  </Lane>
                )
              })}
            </div>
          </div>
        )}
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
        eyebrow={pendingMove ? `${pendingMove.task.id} → ${columnOf('pending').label}` : ''}
        title="What is blocking this task?"
        submitLabel={`Move to ${columnOf('pending').label}`}
        onSubmit={values => {
          const { task, fromMenu } = pendingMove
          if (updateTask(task.id, { status: 'pending', blocker: values.blocker }, `${task.id} → ${columnOf('pending').label}`)) warnIfOver('pending')
          if (fromMenu) refocus(task.id)
        }}
      >
        <Field label="Blocker" wide hint="Shown on the card until the task moves on">
          <input className="input" name="blocker" required placeholder="e.g. Waiting for client test data" />
        </Field>
      </FormModal>
    </main>
  )
}
