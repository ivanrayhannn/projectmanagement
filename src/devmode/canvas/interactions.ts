import { useEffect, useRef, type RefObject } from 'react'
import { invert } from '../model/geometry'
import { absoluteTransform, getNode, isAncestor } from '../model/loader'
import type { Matrix, NodeId } from '../model/types'
import type { DevModeStore } from '../store'
import { isTypingTarget } from '../ui/shortcuts'
import type { Handle } from './overlays/SelectionOverlay'

const DRAG_THRESHOLD = 3

type Gesture =
  | { kind: 'pan'; lastX: number; lastY: number }
  | { kind: 'move'; startX: number; startY: number; started: boolean; items: { id: NodeId; t: Matrix; inv: Matrix }[] }
  | { kind: 'resize'; startX: number; startY: number; started: boolean; handle: Handle; id: NodeId; t: Matrix; w: number; h: number; inv: Matrix }

function nodeIdFromTarget(target: EventTarget | null): NodeId | null {
  const el = (target as Element | null)?.closest?.('[data-node-id]')
  return el ? Number(el.getAttribute('data-node-id')) : null
}

/** Parent-space delta for a page-space delta (handles scaled/rotated ancestors). */
function toParentDelta(inv: Matrix, dx: number, dy: number) {
  return { x: inv[0] * dx + inv[2] * dy, y: inv[1] * dx + inv[3] * dy }
}

/**
 * Pointer and wheel handling for the canvas: pan, zoom, select, hover, move, resize and
 * double-click to edit text. Editing goes through store actions, which refuse in Dev Mode.
 */
export function useCanvasInteractions(containerRef: RefObject<HTMLDivElement | null>, store: DevModeStore) {
  const gesture = useRef<Gesture | null>(null)
  const spaceDown = useRef(false)

  useEffect(() => {
    const el = containerRef.current
    if (!el) return
    const local = (e: { clientX: number; clientY: number }) => {
      const r = el.getBoundingClientRect()
      return { x: e.clientX - r.left, y: e.clientY - r.top }
    }

    const onWheel = (e: WheelEvent) => {
      e.preventDefault()
      const s = store.getState()
      if (e.ctrlKey || e.metaKey) {
        const p = local(e)
        s.zoomAt(Math.exp(-e.deltaY * 0.01), p.x, p.y)
      } else if (e.shiftKey && !e.deltaX) {
        s.panBy(-e.deltaY, 0)
      } else {
        s.panBy(-e.deltaX, -e.deltaY)
      }
    }

    const onPointerDown = (e: PointerEvent) => {
      const s = store.getState()
      if (!s.document) return
      if (s.editingTextId != null) return // textarea handles its own events; blur commits
      // Canvas UI (annotation pins, popovers) handles its own clicks: no select, drag or pan.
      if ((e.target as Element | null)?.closest?.('[data-canvas-ui]')) return
      if (e.button === 1 || (e.button === 0 && spaceDown.current)) {
        e.preventDefault()
        gesture.current = { kind: 'pan', lastX: e.clientX, lastY: e.clientY }
        el.setPointerCapture(e.pointerId)
        el.classList.add('is-panning')
        return
      }
      if (e.button !== 0) return
      const handle = (e.target as Element).closest?.('[data-handle]')?.getAttribute('data-handle') as Handle | null
      if (handle && s.selection.length === 1 && s.canEdit()) {
        const id = s.selection[0]
        const n = getNode(s.document, id)!
        const parentM = n.parent != null ? absoluteTransform(s.document, n.parent) : ([1, 0, 0, 1, 0, 0] as Matrix)
        gesture.current = { kind: 'resize', startX: e.clientX, startY: e.clientY, started: false, handle, id, t: (n.transform ?? [1, 0, 0, 1, 0, 0]) as Matrix, w: n.width, h: n.height, inv: invert(parentM) }
        el.setPointerCapture(e.pointerId)
        return
      }
      const id = nodeIdFromTarget(e.target)
      if (id == null) {
        s.select(null)
        return
      }
      if (e.shiftKey) s.select(id, { additive: true })
      else if (!s.selection.includes(id)) s.select(id)
      const sel = store.getState().selection
      if (!s.canEdit() || !sel.length) return
      const doc = s.document
      const items = sel
        .filter((sid) => !sel.some((o) => o !== sid && isAncestor(doc, o, sid)))
        .map((sid) => {
          const n = getNode(doc, sid)!
          const parentM = n.parent != null ? absoluteTransform(doc, n.parent) : ([1, 0, 0, 1, 0, 0] as Matrix)
          return { id: sid, t: (n.transform ?? [1, 0, 0, 1, 0, 0]) as Matrix, inv: invert(parentM) }
        })
      gesture.current = { kind: 'move', startX: e.clientX, startY: e.clientY, started: false, items }
      el.setPointerCapture(e.pointerId)
    }

    const onPointerMove = (e: PointerEvent) => {
      const s = store.getState()
      const g = gesture.current
      if (!g) {
        if (s.editingTextId == null) s.setHover((e.target as Element | null)?.closest?.('[data-canvas-ui]') ? null : nodeIdFromTarget(e.target))
        return
      }
      if (g.kind === 'pan') {
        s.panBy(e.clientX - g.lastX, e.clientY - g.lastY)
        g.lastX = e.clientX
        g.lastY = e.clientY
        return
      }
      const z = s.viewport.zoom
      const sdx = e.clientX - g.startX
      const sdy = e.clientY - g.startY
      if (!g.started) {
        if (Math.hypot(sdx, sdy) < DRAG_THRESHOLD) return
        if (!s.beginGesture()) {
          gesture.current = null
          return
        }
        g.started = true
      }
      const dx = sdx / z
      const dy = sdy / z
      if (g.kind === 'move') {
        for (const it of g.items) {
          const d = toParentDelta(it.inv, dx, dy)
          const t = it.t
          s.updateNode(it.id, { transform: [t[0], t[1], t[2], t[3], Math.round(t[4] + d.x), Math.round(t[5] + d.y)] })
        }
      } else {
        const d = toParentDelta(g.inv, dx, dy)
        let x = 0, y = 0, w = g.w, h = g.h
        if (g.handle.includes('e')) w = g.w + d.x
        if (g.handle.includes('w')) { w = g.w - d.x; x = d.x }
        if (g.handle.includes('s')) h = g.h + d.y
        if (g.handle.includes('n')) { h = g.h - d.y; y = d.y }
        if (w < 1) { if (g.handle.includes('w')) x = g.w - 1; w = 1 }
        if (h < 1) { if (g.handle.includes('n')) y = g.h - 1; h = 1 }
        const t = g.t
        s.updateNode(g.id, {
          width: Math.round(w),
          height: Math.round(h),
          transform: [t[0], t[1], t[2], t[3], Math.round(t[4] + x), Math.round(t[5] + y)],
        })
      }
    }

    const onPointerUp = (e: PointerEvent) => {
      const g = gesture.current
      gesture.current = null
      el.classList.remove('is-panning')
      if (el.hasPointerCapture(e.pointerId)) el.releasePointerCapture(e.pointerId)
      if (g && g.kind !== 'pan' && g.started) store.getState().endGesture()
    }

    const onDblClick = (e: MouseEvent) => {
      if ((e.target as Element | null)?.closest?.('[data-canvas-ui]')) return
      // With pointer capture the event target is the container, so hit-test at the point.
      const id = nodeIdFromTarget(document.elementFromPoint(e.clientX, e.clientY))
      const s = store.getState()
      if (id == null || !s.document) return
      if (getNode(s.document, id)?.type === 'text') s.startTextEdit(id)
    }

    const onPointerLeave = () => {
      if (!gesture.current) store.getState().setHover(null)
    }

    // Space keeps its native meaning in fields, and on buttons reached with the keyboard (Tab).
    // A button focused by a mouse click does not, so Space still pans after clicking a layer.
    let focusedByPointer = false
    const onAnyPointerDown = () => { focusedByPointer = true }
    const ownsSpace = (t: EventTarget | null) => {
      const el2 = t as HTMLElement | null
      if (!el2?.tagName) return false
      if (isTypingTarget(el2)) return true
      const control = el2.tagName === 'BUTTON' || el2.tagName === 'A' || el2.getAttribute('role') === 'button'
      return control && !focusedByPointer
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Tab') focusedByPointer = false
      if (e.code === 'Space' && !ownsSpace(e.target)) {
        spaceDown.current = true
        el.classList.add('can-pan')
        e.preventDefault()
      }
    }
    const releaseSpace = () => {
      spaceDown.current = false
      el.classList.remove('can-pan')
    }
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') releaseSpace()
    }

    el.addEventListener('wheel', onWheel, { passive: false })
    el.addEventListener('pointerdown', onPointerDown)
    el.addEventListener('pointermove', onPointerMove)
    el.addEventListener('pointerup', onPointerUp)
    el.addEventListener('pointercancel', onPointerUp)
    el.addEventListener('pointerleave', onPointerLeave)
    el.addEventListener('dblclick', onDblClick)
    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('keyup', onKeyUp)
    // Releasing Space in another window would otherwise leave pan mode stuck on.
    window.addEventListener('blur', releaseSpace)
    window.addEventListener('pointerdown', onAnyPointerDown, true)
    return () => {
      el.removeEventListener('wheel', onWheel)
      el.removeEventListener('pointerdown', onPointerDown)
      el.removeEventListener('pointermove', onPointerMove)
      el.removeEventListener('pointerup', onPointerUp)
      el.removeEventListener('pointercancel', onPointerUp)
      el.removeEventListener('pointerleave', onPointerLeave)
      el.removeEventListener('dblclick', onDblClick)
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('keyup', onKeyUp)
      window.removeEventListener('blur', releaseSpace)
      window.removeEventListener('pointerdown', onAnyPointerDown, true)
    }
  }, [containerRef, store])
}
