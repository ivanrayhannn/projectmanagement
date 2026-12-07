import { useEffect, useRef, useState } from 'react'
import Icon from '../../components/ui/Icon.jsx'
import MoveMenu from '../../components/ui/MoveMenu.jsx'
import { useRole } from '../../lib/permissions.js'
import { canManageBacklog, rankBacklog } from '../../store/actions.js'
import ItemRow, { pointsText } from './ItemRow.jsx'

/**
 * The backlog in priority order (PRD Module 7): rank 1 is the next item to plan into a sprint.
 * A PM or admin changes the order by dragging a row by its handle, or with the row's menu (to the
 * top, up one, down one, to the bottom), which also works by keyboard and touch. Rank is the order
 * of work; the priority tag is the urgency the reporter gave, so the two can differ.
 */
export default function BacklogList({ items, points }) {
  const canManage = canManageBacklog(useRole().id)
  const [drag, setDrag] = useState(null)
  // Where a dragged row would land: { id, after }.
  const [drop, setDrop] = useState(null)
  const [moved, setMoved] = useState(null)
  const list = useRef(null)
  const ids = items.map(t => t.id)

  // Keep focus on the moved row's menu button, and fade its highlight after a moment.
  useEffect(() => {
    if (!moved) return
    if (moved.focus) list.current?.querySelector(`[data-id="${moved.id}"] .bl-move`)?.focus()
    const timer = setTimeout(() => setMoved(null), 1600)
    return () => clearTimeout(timer)
  }, [moved])

  const move = (id, to, focus = true) => {
    const rest = ids.filter(x => x !== id)
    const at = Math.max(0, Math.min(rest.length, to))
    const order = [...rest.slice(0, at), id, ...rest.slice(at)]
    if (order.join() === ids.join()) return
    if (rankBacklog(order, id)) setMoved({ id, focus })
  }

  const targetsFor = i => [
    i > 0 && { status: 'top', label: 'To the top', note: 'Rank 1' },
    i > 0 && { status: 'up', label: 'Up one', note: `Rank ${i}` },
    i < ids.length - 1 && { status: 'down', label: 'Down one', note: `Rank ${i + 2}` },
    i < ids.length - 1 && { status: 'bottom', label: 'To the bottom', note: `Rank ${ids.length}` },
  ].filter(Boolean)
  const onMenu = (id, i, where) => move(id, { top: 0, up: i - 1, down: i + 1, bottom: ids.length - 1 }[where])

  const rowDrag = (task, i) => (canManage ? {
    'data-id': task.id,
    draggable: true,
    onDragStart: event => {
      event.dataTransfer.effectAllowed = 'move'
      event.dataTransfer.setData('text/plain', task.id)
      setDrag(task.id)
    },
    onDragOver: event => {
      if (!drag) return
      event.preventDefault()
      const box = event.currentTarget.getBoundingClientRect()
      const after = event.clientY > box.top + box.height / 2
      if (drop?.id !== task.id || drop.after !== after) setDrop({ id: task.id, after })
    },
    onDrop: event => {
      event.preventDefault()
      if (drag && drop) {
        const rest = ids.filter(x => x !== drag)
        const at = rest.indexOf(drop.id) + (drop.after ? 1 : 0)
        move(drag, at, false)
      }
      setDrag(null)
      setDrop(null)
    },
    onDragEnd: () => {
      setDrag(null)
      setDrop(null)
    },
  } : { 'data-id': task.id })

  return (
    <section className="card bl-section" aria-labelledby="bl-backlog-title">
      <div className="bl-section__head">
        <div className="bl-section__title">
          <h2 id="bl-backlog-title" className="card-title">Backlog</h2>
          <span className="bl-count">{items.length}</span>
        </div>
        <span className="hint">
          {canManage
            ? 'Rank 1 goes into the next sprint first. Drag a row by its handle, or use its menu, to change the order.'
            : 'Rank 1 goes into the next sprint first. Only a PM or admin changes the order.'}
        </span>
        <span className="bl-points">{pointsText(points)}</span>
      </div>
      {items.length ? (
        <ol className={'bl-items bl-ranked' + (drag ? ' is-dragging' : '')} ref={list}>
          {items.map((t, i) => (
            <ItemRow key={t.id} task={t} rank={i + 1}
              className={[
                drag === t.id && 'is-dragged',
                moved?.id === t.id && 'is-moved',
                drop?.id === t.id && drag !== t.id && (drop.after ? 'is-drop-after' : 'is-drop-before'),
              ].filter(Boolean).join(' ')}
              rowProps={rowDrag(t, i)}
              lead={canManage ? <span className="bl-grip" aria-hidden="true" title="Drag to reorder"><Icon name="grip-vertical" /></span> : null}
              tail={canManage && items.length > 1 ? (
                <MoveMenu task={t} targets={targetsFor(i)} onMove={where => onMenu(t.id, i, where)}
                  icon="arrow-up-down" heading="Move in the backlog" className="bl-move"
                  label={`Change the rank of ${t.id}, now ${i + 1} of ${items.length}`} />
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
