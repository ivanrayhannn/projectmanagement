import { useState } from 'react'
import Icon from '../../components/ui/Icon.jsx'
import Modal, { Field, FormModal } from '../../components/ui/Modal.jsx'
import MoveMenu from '../../components/ui/MoveMenu.jsx'
import ProgressBar from '../../components/ui/ProgressBar.jsx'
import Segmented from '../../components/ui/Segmented.jsx'
import Tag from '../../components/ui/Tag.jsx'
import { SendButton, SendError, useSend } from '../../components/ui/useSend.jsx'
import { memberById } from '../../data/lookup.js'
import { TASK_STATUSES } from '../../data/tasks.js'
import { averageVelocity, pointsOf, sprintDays } from '../../lib/backlog.js'
import { TODAY, formatDate, formatShort } from '../../lib/dates.js'
import { doneBlockedText, doneBlockers } from '../../lib/doneRules.js'
import { canEdit } from '../../lib/permissions.js'
import { setHashParams, useHashRoute } from '../../lib/useHashRoute.js'
import { completeSprint, startSprint, updateTask } from '../../store/actions.js'
import ItemRow, { pointsText } from './ItemRow.jsx'
import { draggedItem, isItemDrag, startItemDrag } from './dnd.js'

const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`
const statusById = Object.fromEntries(TASK_STATUSES.map(s => [s.id, s]))

/**
 * The running sprint (PRD Module 7): goal, days left, points done, and its items in status columns.
 * An item's status changes from its menu or by dragging it to another column (Pending asks what
 * blocks it; Done follows the Done rules, and a refusal stays on the item until it moves).
 * ?who narrows the columns to one person. A PM or admin completes the sprint here, choosing where
 * unfinished items go; with no sprint running, they start the next planned one.
 */
export default function ActiveSprint({ board, db, projectId, canManage, onEdit }) {
  const { params } = useHashRoute()
  const [confirm, setConfirm] = useState(null)
  const [blocking, setBlocking] = useState(null)
  // Done refused, per item: why, shown on the item until its status changes.
  const [refused, setRefused] = useState({})
  const [dragId, setDragId] = useState(null)
  const [overCol, setOverCol] = useState(null)
  // Status changes said to screen readers (the toast also says them, but can be dismissed).
  const [said, setSaid] = useState('')
  const active = board.active

  if (!active) {
    const next = board.planned[0]
    return (
      <>
        <section className="card bl-state">
          <Icon name="calendar" />
          <p className="bl-state__title">No sprint is running.</p>
          <p className="hint">
            {next ? `${next.sprint.name} is planned for ${formatShort(next.sprint.start)} to ${formatShort(next.sprint.end)}, with ${plural(next.items.length, 'item')} and ${pointsText(next.points)}.` : 'Plan a sprint from the backlog first.'}
          </p>
          <div className="layout-cluster">
            {next && canManage ? (
              <button type="button" className="btn btn--primary btn--sm" onClick={() => setConfirm('start')}>
                <Icon name="play" />
                Start {next.sprint.name}
              </button>
            ) : null}
            <button type="button" className="btn btn--secondary btn--sm" onClick={() => setHashParams({ view: null })}>Open the backlog</button>
          </div>
        </section>
        {next ? <StartSprint open={confirm === 'start'} row={next} velocity={averageVelocity(db, projectId)} onClose={() => setConfirm(null)} /> : null}
      </>
    )
  }

  const { sprint, items, points, done } = active
  const days = sprintDays(sprint, TODAY)
  const share = points ? Math.round((done / points) * 100) : 0
  const doneItems = items.filter(t => t.status === 'done').length
  // Scope change since the start, when the sprint recorded what it started with.
  const startIds = sprint.committedIds ? new Set(sprint.committedIds) : null
  const added = startIds ? items.filter(t => !startIds.has(t.id)) : []
  const removed = startIds ? sprint.committedIds.filter(id => !items.some(t => t.id === id)).length : 0
  const people = [...new Set(items.map(t => t.assignee))].filter(id => memberById[id])
  const who = people.includes(params.get('who')) ? params.get('who') : 'all'
  const shown = who === 'all' ? items : items.filter(t => t.assignee === who)
  const whoOptions = [
    { value: 'all', label: 'Everyone', count: items.length },
    ...people.map(id => ({ value: id, label: memberById[id].name.split(' ')[0], count: items.filter(t => t.assignee === id).length })),
  ]

  const clearRefusal = id => setRefused(r => {
    if (!(id in r)) return r
    const next = { ...r }
    delete next[id]
    return next
  })
  const setStatus = (task, status, { focus = true } = {}) => {
    if (task.status === status || !canEdit(task)) return
    if (status === 'pending') {
      setBlocking(task)
      return
    }
    const blockers = status === 'done' ? doneBlockers(task, db.tasks) : []
    if (updateTask(task.id, { status }, `${task.id} → ${statusById[status].label}`)) {
      clearRefusal(task.id)
      setSaid(`${task.id} is now ${statusById[status].label}.`)
    } else if (blockers.length) {
      setRefused(r => ({ ...r, [task.id]: doneBlockedText(blockers) }))
      setSaid(`${task.id} cannot be Done yet: ${doneBlockedText(blockers)}.`)
    }
    if (focus) requestAnimationFrame(() => document.querySelector(`.bl-columns [data-id="${task.id}"] .bl-move`)?.focus({ preventScroll: true }))
  }
  // Dropping an item on a column sets that column's status.
  const columnDrop = statusId => ({
    onDragOver: event => {
      if (!isItemDrag(event) || !dragId) return
      event.preventDefault()
      event.dataTransfer.dropEffect = 'move'
      if (overCol !== statusId) setOverCol(statusId)
    },
    onDragLeave: event => {
      if (!event.currentTarget.contains(event.relatedTarget) && overCol === statusId) setOverCol(null)
    },
    onDrop: event => {
      event.preventDefault()
      setOverCol(null)
      setDragId(null)
      const task = items.find(t => t.id === draggedItem(event))
      if (task) setStatus(task, statusId, { focus: false })
    },
  })

  return (
    <div className="layout-stack">
      <section className="card bl-section bl-current" aria-labelledby="bl-current-title">
        <div className="bl-section__head">
          <div className="bl-section__title">
            <h2 id="bl-current-title" className="card-title">{sprint.name}</h2>
            <Tag tone="info">Active</Tag>
          </div>
          <span className="meta-text">{formatShort(sprint.start)} to {formatShort(sprint.end)} · {days.left ? `${plural(days.left, 'work day')} left of ${days.total}` : 'Last work day has passed'}</span>
          {canManage ? (
            <button type="button" className="btn btn--secondary btn--sm bl-current__complete" onClick={() => setConfirm('complete')}>
              <Icon name="circle-check" />
              Complete sprint
            </button>
          ) : null}
        </div>
        <p className="bl-goal"><span className="label-sm">Goal</span>{sprint.goal}</p>
        <div className="bl-current__progress">
          <span className="meta-text">{done} of {pointsText(points)} done ({share}%) · {doneItems} of {plural(items.length, 'item')} done</span>
          <ProgressBar value={share} tone="var(--color-positive)" />
          {startIds ? (
            <span className="hint">
              Started with {pointsText(sprint.committed)}.
              {added.length || removed ? ` Since then ${[added.length ? `${plural(added.length, 'item')} added (${pointsText(pointsOf(added))})` : null, removed ? `${plural(removed, 'item')} taken out` : null].filter(Boolean).join(', ')}.` : ' Scope unchanged since the start.'}
            </span>
          ) : null}
          {days.left === 0 ? <span className="hint">The sprint's last day has passed; complete it to close the numbers and carry over what is left.</span> : null}
        </div>
      </section>

      {people.length > 1 ? (
        <div className="bl-who">
          <span className="label-sm">Show</span>
          <Segmented label="Show items of" options={whoOptions} value={who} onChange={value => setHashParams({ who: value === 'all' ? null : value })} />
        </div>
      ) : null}

      <div className="bl-columns">
        {TASK_STATUSES.map(s => {
          const own = shown.filter(t => t.status === s.id)
          return (
            <section key={s.id} className={'card bl-column' + (overCol === s.id && dragId && items.find(t => t.id === dragId)?.status !== s.id ? ' is-drop-zone' : '')} aria-labelledby={`bl-col-${s.id}`} {...columnDrop(s.id)}>
              <div className="bl-column__head">
                <h3 id={`bl-col-${s.id}`} className="bl-column__title">{s.label}</h3>
                <span className="bl-count">{own.length}</span>
                <span className="bl-points">{pointsText(pointsOf(own))}</span>
              </div>
              {own.length ? (
                <ul className="bl-items bl-items--stacked">
                  {own.map(t => (
                    <ItemRow key={t.id} task={t} showStatus={false} onEdit={onEdit}
                      className={dragId === t.id ? 'is-dragged' : ''}
                      note={refused[t.id] ? <span className="bl-item__refused" role="note"><Icon name="triangle-alert" />Not Done yet: {refused[t.id]}</span> : null}
                      rowProps={canEdit(t) ? {
                        'data-id': t.id,
                        draggable: true,
                        onDragStart: event => {
                          startItemDrag(event, t.id)
                          setDragId(t.id)
                        },
                        onDragEnd: () => {
                          setDragId(null)
                          setOverCol(null)
                        },
                      } : { 'data-id': t.id }}
                      lead={canEdit(t) ? <span className="bl-grip" aria-hidden="true" title="Drag to another status"><Icon name="grip-vertical" /></span> : null}
                      tail={canEdit(t) ? (
                        <MoveMenu task={t} onMove={status => setStatus(t, status)} icon="arrow-right" heading="Set status" className="bl-move"
                          label={`Set the status of ${t.id}, now ${s.label}`}
                          targets={TASK_STATUSES.filter(x => x.id !== t.status).map(x => ({ status: x.id, label: x.label, note: x.id === 'pending' ? 'Asks what blocks it' : x.id === 'done' ? 'Sub-tasks and Urgent bugs closed first' : null }))} />
                      ) : null}
                    />
                  ))}
                </ul>
              ) : <p className="bl-empty hint">{who === 'all' ? `Nothing ${s.label.toLowerCase()}.` : `Nothing ${s.label.toLowerCase()} for ${memberById[who].name.split(' ')[0]}.`}</p>}
            </section>
          )
        })}
      </div>

      <p className="sr-only" aria-live="polite">{said}</p>
      <CompleteSprint open={confirm === 'complete'} row={active} planned={board.planned} onClose={() => setConfirm(null)} />
      <FormModal open={Boolean(blocking)} onClose={() => setBlocking(null)}
        eyebrow={blocking ? `${blocking.id} → Pending` : ''} title="What is blocking this item?" submitLabel="Move to Pending"
        onSubmit={values => {
          if (updateTask(blocking.id, { status: 'pending', blocker: values.blocker.trim() }, `${blocking.id} → Pending`)) {
            clearRefusal(blocking.id)
            setSaid(`${blocking.id} is now Pending.`)
          }
        }}>
        <Field label="Blocker" wide hint="Shown on the item until it moves on">
          <input className="input" name="blocker" required maxLength={200} placeholder="Like: Waiting for vendor sandbox access" />
        </Field>
      </FormModal>
    </div>
  )
}

/** Confirm the start of the next planned sprint: its dates, goal, items and points against velocity. */
function StartSprint({ open, row, velocity, onClose }) {
  const send = useSend(`sprint:start:${row.sprint.id}`)
  const { sprint, items, points, unestimated } = row
  const early = sprint.start > TODAY
  return (
    <Modal open={open} onClose={onClose} eyebrow="Backlog & Sprint" title={`Start ${sprint.name}?`}>
      {open ? (
        <div className="form">
          <dl className="bl-facts field--wide">
            <div><dt className="label-sm">Dates</dt><dd>{formatDate(sprint.start)} to {formatDate(sprint.end)}</dd></div>
            <div><dt className="label-sm">Items</dt><dd>{items.length}{unestimated ? `, ${unestimated} not estimated` : ''}</dd></div>
            <div><dt className="label-sm">Points</dt><dd>{pointsText(points)}{velocity != null ? ` · velocity ${velocity}` : ''}</dd></div>
          </dl>
          <p className="field--wide bl-goal-box"><span className="label-sm">Goal</span>{sprint.goal}</p>
          {items.length === 0 ? <p className="field--wide bl-plan__warn"><Icon name="triangle-alert" /><span>The sprint has no items yet. Plan it first, or start it empty and add items as you go.</span></p> : null}
          {velocity != null && points > velocity ? <p className="field--wide bl-plan__warn"><Icon name="triangle-alert" /><span>{points - velocity} points more than the team usually completes.</span></p> : null}
          <p className="hint field--wide">
            {early ? `It was planned to start on ${formatDate(sprint.start)}; starting now keeps those dates. ` : ''}
            What it holds now becomes its commitment, so items added later show as scope added.
          </p>
          <SendError send={send} what="started" />
          <div className="form__actions">
            <button type="button" className="btn btn--secondary" onClick={onClose}>Cancel</button>
            <SendButton send={send} type="button" icon="play" label={`Start ${sprint.name}`} busyLabel="Starting…"
              onClick={() => send.run(() => startSprint(sprint.id) && onClose())} />
          </div>
        </div>
      ) : null}
    </Modal>
  )
}

/** Complete the running sprint: what was done, and where the unfinished items go. */
function CompleteSprint({ open, row, planned, onClose }) {
  return (
    <Modal open={open} onClose={onClose} eyebrow="Backlog & Sprint" title={`Complete ${row.sprint.name}?`}>
      {open ? <CompleteBody row={row} planned={planned} onClose={onClose} /> : null}
    </Modal>
  )
}

function CompleteBody({ row, planned, onClose }) {
  const { sprint, items, done } = row
  const [carry, setCarry] = useState(planned[0]?.sprint.id ?? '')
  const send = useSend(`sprint:complete:${sprint.id}`)
  const open = items.filter(t => t.status !== 'done')
  const committed = sprint.committed ?? pointsOf(items)
  const left = sprintDays(sprint, TODAY).left
  const target = planned.find(r => r.sprint.id === carry)?.sprint
  return (
    <form className="form" onSubmit={event => {
      event.preventDefault()
      send.run(() => completeSprint(sprint.id, carry || null) && onClose())
    }}>
      <dl className="bl-facts field--wide">
        <div><dt className="label-sm">Completed</dt><dd>{done} of {pointsText(committed)}</dd></div>
        <div><dt className="label-sm">Items done</dt><dd>{items.length - open.length} of {items.length}</dd></div>
        <div><dt className="label-sm">Unfinished</dt><dd>{open.length ? `${plural(open.length, 'item')}, ${pointsText(pointsOf(open))}` : 'None'}</dd></div>
      </dl>
      {left > 0 ? <p className="field--wide bl-plan__warn"><Icon name="triangle-alert" /><span>{plural(left, 'work day')} {left === 1 ? 'is' : 'are'} still left. Completing now closes the sprint early.</span></p> : null}
      {open.length ? (
        <>
          <label className="field field--wide">
            <span className="field__label">Unfinished items go to</span>
            <select className="input" value={carry} onChange={e => { setCarry(e.target.value); send.clear() }} aria-describedby="bl-carry-note">
              {planned.map(r => <option key={r.sprint.id} value={r.sprint.id}>{r.sprint.name} (planned, starts {formatShort(r.sprint.start)})</option>)}
              <option value="">The backlog</option>
            </select>
            <span id="bl-carry-note" className="hint">
              {target ? `They join ${target.name}; any due after ${formatShort(target.end)} moves to that day.` : 'They go back to the backlog with their rank, to be planned again.'}
            </span>
          </label>
          <ul className="bl-carry field--wide" aria-label="Unfinished items">
            {open.map(t => (
              <li key={t.id}>
                <span className="meta-text">{t.id}</span> {t.title}
                <span className="bl-carry__meta">{statusById[t.status]?.label}{t.points != null ? ` · ${pointsText(t.points)}` : ''}</span>
              </li>
            ))}
          </ul>
        </>
      ) : <p className="hint field--wide">Everything in the sprint is done.</p>}
      <p className="hint field--wide">The sprint closes with {done} completed points, which count in the velocity.</p>
      <SendError send={send} what="completed" />
      <div className="form__actions">
        <button type="button" className="btn btn--secondary" onClick={onClose}>Cancel</button>
        <SendButton send={send} icon="circle-check" label={`Complete ${sprint.name}`} busyLabel="Completing…" />
      </div>
    </form>
  )
}
