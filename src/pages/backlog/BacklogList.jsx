import { useEffect, useRef, useState } from 'react'
import Icon from '../../components/ui/Icon.jsx'
import MoveMenu from '../../components/ui/MoveMenu.jsx'
import { byPriority } from '../../lib/backlog.js'
import { useRole } from '../../lib/permissions.js'
import { canManageBacklog, rankBacklog } from '../../store/actions.js'
import ItemRow, { pointsText } from './ItemRow.jsx'
import { draggedItem, isItemDrag, startItemDrag } from './dnd.js'

// Menu choices that change the rank; the others move the item into a sprint.
const RANK_KEYS = new Set(['top', 'up', 'down', 'bottom'])

/**
 * The backlog in priority order (PRD Module 7): rank 1 is the next item to plan into a sprint.
 * A PM or admin changes the order by dragging a row by its handle, or with the row's menu (to the
 * top, up one, down one, to the bottom), which also works by keyboard and touch. On the menu button,
 * Alt with the up or down arrow moves one place, Alt with Home or End to the top or bottom.
 * "Order by priority" ranks Urgent first and keeps the order within a priority. The last change
 * can be undone from the bar under the heading. Rank is the order of work; the priority tag is
 * the urgency the reporter gave, so the two can differ.
 */
export default function BacklogList({ items, points, onEdit, moves }) {
  const canManage = canManageBacklog(useRole().id)
  const [drag, setDrag] = useState(null)
  // Where a dragged row would land: { id, after }.
  const [drop, setDrop] = useState(null)
  const [moved, setMoved] = useState(null)
  // The last change, to undo it: { text, before (ids in the old order), id }.
  const [last, setLast] = useState(null)
  const list = useRef(null)
  const ids = items.map(t => t.id)

  // A row dragged into a sprint leaves this list before its dragend arrives, so forget it here.
  const dragGone = Boolean(drag && !ids.includes(drag))
  useEffect(() => {
    if (!dragGone) return
    setDrag(null)
    setDrop(null)
  }, [dragGone])

  // Keep focus on the moved row's menu button, and fade its highlight after a moment.
  useEffect(() => {
    if (!moved) return
    if (moved.focus) list.current?.querySelector(`[data-id="${moved.id}"] .bl-move`)?.focus()
    const timer = setTimeout(() => setMoved(null), 1600)
    return () => clearTimeout(timer)
  }, [moved])

  // An undo kept for items no longer in the backlog (planned into a sprint, done) would reorder
  // the wrong list, so it lapses when the backlog's items change.
  const itemsKey = [...ids].sort().join()
  useEffect(() => setLast(null), [itemsKey])

  const reorder = (order, change, focusId) => {
    if (order.join() === ids.join()) return false
    if (!rankBacklog(order, change.id, { silent: true })) return false
    setLast({ ...change, before: ids })
    setMoved(focusId === undefined ? null : { id: change.id, focus: focusId })
    return true
  }

  const move = (id, to, focus = true) => {
    const rest = ids.filter(x => x !== id)
    const at = Math.max(0, Math.min(rest.length, to))
    const order = [...rest.slice(0, at), id, ...rest.slice(at)]
    reorder(order, { id, text: `${id} moved from rank ${ids.indexOf(id) + 1} to ${at + 1}.` }, focus)
  }

  const prioritized = byPriority(items).map(t => t.id)
  const inPriorityOrder = prioritized.join() === ids.join()
  const orderByPriority = () => {
    const shifted = prioritized.filter((id, i) => ids[i] !== id).length
    reorder(prioritized, { id: null, text: `Ordered by priority: ${shifted} of ${ids.length} items changed rank.` })
  }

  const undo = () => {
    if (!last) return
    if (rankBacklog(last.before, null, { silent: true })) {
      setMoved(last.id ? { id: last.id, focus: false } : null)
      setLast({ text: 'Change undone.', undone: true })
    }
  }

  // Alt with an arrow, Home or End on a row's menu button moves the row without opening the menu.
  const keyMove = (id, i) => event => {
    if (!event.altKey) return
    const to = { ArrowUp: i - 1, ArrowDown: i + 1, Home: 0, End: ids.length - 1 }[event.key]
    if (to == null) return
    event.preventDefault()
    if (to >= 0 && to < ids.length && to !== i) move(id, to)
  }

  const targetsFor = i => [
    i > 0 && { status: 'top', label: 'To the top', note: 'Rank 1' },
    i > 0 && { status: 'up', label: 'Up one', note: `Rank ${i}` },
    i < ids.length - 1 && { status: 'down', label: 'Down one', note: `Rank ${i + 2}` },
    i < ids.length - 1 && { status: 'bottom', label: 'To the bottom', note: `Rank ${ids.length}` },
  ].filter(Boolean)
  const onMenu = (id, i, where) => (RANK_KEYS.has(where)
    ? move(id, { top: 0, up: i - 1, down: i + 1, bottom: ids.length - 1 }[where])
    : moves?.move(id, where))

  // An item dragged in from a sprint joins the backlog at the drop point (`at`, or the end).
  const [outsideOver, setOutsideOver] = useState(false)
  const takeIn = (id, at = ids.length) => {
    if (!moves || !moves.move(id, 'backlog')) return
    const order = [...ids.slice(0, at), id, ...ids.slice(at)]
    rankBacklog(order, id, { silent: true })
    setMoved({ id, focus: false })
  }
  const sectionDrop = canManage && moves ? {
    onDragOver: event => {
      if ((drag && ids.includes(drag)) || !isItemDrag(event)) return
      event.preventDefault()
      if (!outsideOver) setOutsideOver(true)
    },
    onDragLeave: event => {
      if (!event.currentTarget.contains(event.relatedTarget)) {
        setOutsideOver(false)
        setDrop(null)
      }
    },
    onDrop: event => {
      event.preventDefault()
      setOutsideOver(false)
      setDrop(null)
      const id = draggedItem(event)
      if (id && !ids.includes(id)) takeIn(id)
    },
  } : {}

  const rowDrag = (task, i) => (canManage ? {
    'data-id': task.id,
    draggable: true,
    onDragStart: event => {
      startItemDrag(event, task.id)
      setDrag(task.id)
    },
    onDragOver: event => {
      if (!isItemDrag(event) || (!moves && !drag)) return
      event.preventDefault()
      const box = event.currentTarget.getBoundingClientRect()
      const after = event.clientY > box.top + box.height / 2
      if (drop?.id !== task.id || drop.after !== after) setDrop({ id: task.id, after })
    },
    onDrop: event => {
      event.preventDefault()
      event.stopPropagation()
      // The drop point comes from the event itself: the last dragover may not have rendered yet.
      const box = event.currentTarget.getBoundingClientRect()
      const after = event.clientY > box.top + box.height / 2
      const id = draggedItem(event)
      if (id && ids.includes(id)) {
        if (id !== task.id) move(id, ids.filter(x => x !== id).indexOf(task.id) + (after ? 1 : 0), false)
      } else if (id) {
        takeIn(id, ids.indexOf(task.id) + (after ? 1 : 0))
      }
      setDrag(null)
      setDrop(null)
      setOutsideOver(false)
    },
    onDragEnd: () => {
      setDrag(null)
      setDrop(null)
    },
  } : { 'data-id': task.id })

  return (
    <section className={'card bl-section' + (outsideOver ? ' is-drop-zone' : '')} aria-labelledby="bl-backlog-title" {...sectionDrop}>
      <div className="bl-section__head">
        <div className="bl-section__title">
          <h2 id="bl-backlog-title" className="card-title">Backlog</h2>
          <span className="bl-count">{items.length}</span>
        </div>
        <span className="hint bl-section__hint">
          {canManage
            ? 'Rank 1 goes into the next sprint first. Drag a row by its handle or use its menu; on the menu button, Alt with an arrow key moves it too.'
            : 'Rank 1 goes into the next sprint first. Only a PM or admin changes the order.'}
        </span>
        <span className="bl-points">{pointsText(points)}</span>
        {canManage && items.length > 1 ? (
          <button type="button" className="btn btn--secondary btn--sm bl-prio" onClick={orderByPriority} disabled={inPriorityOrder}
            title={inPriorityOrder ? 'Already in priority order' : 'Urgent first, then High, Medium and Low; the order within a priority stays'}>
            <Icon name="list-ordered" />
            Order by priority
          </button>
        ) : null}
      </div>
      <div className="bl-undo" aria-live="polite">
        {last ? (
          <p className="bl-undo__bar">
            <Icon name={last.undone ? 'rotate-ccw' : 'circle-check'} />
            <span>{last.text}</span>
            {last.undone ? null : (
              <button type="button" className="btn btn--ghost btn--sm" onClick={undo}>Undo</button>
            )}
            <button type="button" className="icon-btn bl-undo__close" onClick={() => setLast(null)} aria-label="Dismiss">
              <Icon name="x" />
            </button>
          </p>
        ) : null}
      </div>
      {items.length ? (
        <ol className={'bl-items bl-ranked' + (drag ? ' is-dragging' : '')} ref={list}>
          {items.map((t, i) => (
            <ItemRow key={t.id} task={t} rank={i + 1} onEdit={onEdit}
              className={[
                drag === t.id && 'is-dragged',
                moved?.id === t.id && 'is-moved',
                drop?.id === t.id && drag !== t.id && (drop.after ? 'is-drop-after' : 'is-drop-before'),
              ].filter(Boolean).join(' ')}
              rowProps={rowDrag(t, i)}
              lead={canManage ? <span className="bl-grip" aria-hidden="true" title="Drag to reorder"><Icon name="grip-vertical" /></span> : null}
              tail={canManage && (items.length > 1 || moves?.targets(t).length) ? (
                <MoveMenu task={t} targets={[...targetsFor(i), ...(moves ? moves.targets(t) : [])]} onMove={where => onMenu(t.id, i, where)}
                  icon="arrow-up-down" heading="Move" className="bl-move"
                  onButtonKeyDown={keyMove(t.id, i)} keyShortcuts="Alt+ArrowUp Alt+ArrowDown Alt+Home Alt+End"
                  label={`Move ${t.id}: rank ${i + 1} of ${items.length}, or into a sprint`} />
              ) : null}
            />
          ))}
        </ol>
      ) : (
        <p className="bl-empty hint">The backlog is empty: every open item is in a sprint.</p>
      )}
    </section>
  )
}
