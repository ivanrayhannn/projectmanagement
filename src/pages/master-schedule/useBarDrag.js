import { useEffect, useRef, useState } from 'react'
import { addDays } from '../../lib/dates.js'

/**
 * What the PM can drag on a row: a milestone not reached moves; a started item only stretches or
 * shortens its finish (its start is history); an item not started moves and resizes at both ends.
 * Done items are history and do not move.
 */
export function dragModes(row) {
  if (row.state === 'done') return []
  if (row.isMilestone) return ['move']
  if (row.actualStart) return ['end']
  return ['move', 'start', 'end']
}

/** Dates of a row while it is dragged `delta` days in `mode`; a bar never gets shorter than one day. */
export function draggedDates(row, mode, delta) {
  const { start, end } = row.current
  if (mode === 'move') return { start: addDays(start, delta), end: addDays(end, delta) }
  if (mode === 'start') {
    const next = addDays(start, delta)
    return { start: next > end ? end : next, end }
  }
  const next = addDays(end, delta)
  return { start, end: next < start ? start : next }
}

/**
 * Drag and keyboard rescheduling of Gantt bars. Pointer: drag the bar to move it, its edges to
 * resize; the shift snaps to whole days. Keyboard on a focused bar: ← → move (or shift the finish
 * when only the finish can change), Shift + ← → change the finish, Enter asks for the change,
 * Esc drops it. A finished change goes to `onCommit(row, { start, end })`; `canStart()` can refuse.
 */
export function useBarDrag({ dayPx, onCommit, canStart }) {
  const [drag, setDragState] = useState(null) // { row, mode, delta, pointer: boolean }
  // The same drag, readable from event handlers without waiting for a render.
  const current = useRef(null)
  const setDrag = next => {
    current.current = next
    setDragState(next)
  }
  const origin = useRef(null)
  const commit = useRef(onCommit)
  commit.current = onCommit

  const pointer = Boolean(drag?.pointer)
  useEffect(() => {
    if (!pointer) return undefined
    const move = event => {
      const d = current.current
      const delta = Math.round((event.clientX - origin.current) / dayPx)
      if (d && d.delta !== delta) setDrag({ ...d, delta })
    }
    const up = () => {
      const d = current.current
      setDrag(null)
      if (d && d.delta !== 0) commit.current(d.row, draggedDates(d.row, d.mode, d.delta))
    }
    const cancel = () => setDrag(null)
    const escape = event => {
      if (event.key === 'Escape') cancel()
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
    window.addEventListener('pointercancel', cancel)
    window.addEventListener('keydown', escape)
    return () => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      window.removeEventListener('pointercancel', cancel)
      window.removeEventListener('keydown', escape)
    }
  }, [pointer, dayPx])

  return {
    drag,
    /** Pointer down on a bar (mode 'move') or one of its edges ('start' | 'end'). */
    pointerDown(row, mode, event) {
      if (event.button !== 0 || !dragModes(row).includes(mode)) return
      event.preventDefault()
      event.stopPropagation()
      if (canStart && !canStart(row)) return
      origin.current = event.clientX
      setDrag({ row, mode, delta: 0, pointer: true })
    },
    keyDown(row, event) {
      const modes = dragModes(row)
      if (!modes.length) return
      if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
        event.preventDefault()
        const mode = event.shiftKey || !modes.includes('move') ? 'end' : 'move'
        if (!modes.includes(mode)) return
        if (!current.current && canStart && !canStart(row)) return
        const step = event.key === 'ArrowRight' ? 1 : -1
        const d = current.current
        setDrag(d && d.row.id === row.id && d.mode === mode ? { ...d, delta: d.delta + step } : { row, mode, delta: step, pointer: false })
      } else if (event.key === 'Enter' && current.current?.row.id === row.id) {
        event.preventDefault()
        const d = current.current
        setDrag(null)
        if (d.delta !== 0) commit.current(row, draggedDates(row, d.mode, d.delta))
      } else if (event.key === 'Escape' && current.current) {
        event.preventDefault()
        setDrag(null)
      }
    },
    blur(row) {
      const d = current.current
      if (d && !d.pointer && d.row.id === row.id) setDrag(null)
    },
  }
}
