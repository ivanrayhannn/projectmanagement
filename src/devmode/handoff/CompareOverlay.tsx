import { useCanvas } from '../canvas/CanvasContext'
import { Pill } from '../canvas/overlays/Pill'
import { pageOf } from '../model/loader'
import type { Rect } from '../model/types'
import { useStore } from '../store/react'
import { getCompareDiff } from './compare'
import { KIND_LABEL, type ElementDiff, type FrameDiff } from './diff'

export const COMPARE_COLORS = { modified: '#f08c00', added: '#2fb344', removed: '#e5484d' } as const

const GEOMETRY = new Set(['transform.x', 'transform.y', 'width', 'height', 'rotation', 'parent'])

/** Where an element sat in the snapshot, lined up with the frame's current position. */
export function oldBounds(diff: FrameDiff, el: ElementDiff, frameId: number): Rect | null {
  const r = el.snapshotBounds
  if (!r) return null
  // The frame itself is shown where it really was; its descendants follow the frame.
  if (el.nodeId === frameId) return r
  return { x: r.x + diff.frameShift.dx, y: r.y + diff.frameShift.dy, width: r.width, height: r.height }
}

/**
 * Compare highlights: modified = orange (dashed ghost at the old place when geometry changed),
 * added = green, removed = red dashed at the snapshot position.
 */
export function CompareOverlay() {
  const frameId = useStore((s) => s.compareFrameId)
  const focusId = useStore((s) => s.compareFocusId)
  const diff = useStore(getCompareDiff)
  const { document: doc, pageId, boundsOf, toScreen } = useCanvas()
  if (frameId == null || !diff || pageOf(doc, frameId) !== pageId) return null

  const ordered = [...diff.elements].sort((a, b) => Number(a.nodeId === focusId) - Number(b.nodeId === focusId))
  const items = ordered.map((el) => {
    const color = COMPARE_COLORS[el.kind]
    const focused = el.nodeId === focusId
    const live = el.kind === 'removed' ? undefined : boundsOf(el.nodeId)
    const old = el.kind === 'added' ? null : oldBounds(diff, el, frameId)
    const showGhost = el.kind === 'modified' && old && el.changes.some((c) => GEOMETRY.has(c.path))
    const main = el.kind === 'removed' ? old : live
    if (!main) return null
    const r = toScreen(main)
    const isRoot = el.nodeId === frameId
    return (
      <g key={`${el.kind}-${el.nodeId}`} data-testid="compare-highlight" data-kind={el.kind} data-node-id={el.nodeId} data-focused={focused || undefined}>
        {showGhost && old && (() => {
          const o = toScreen(old)
          return <rect className="ov-cmp-ghost" x={o.x} y={o.y} width={o.width} height={o.height} stroke={color} data-testid="compare-ghost" />
        })()}
        <rect
          className={`ov-cmp is-${el.kind}${focused ? ' is-focused' : ''}`}
          x={r.x}
          y={r.y}
          width={r.width}
          height={r.height}
          stroke={color}
          fill={isRoot ? 'none' : color}
          strokeDasharray={el.kind === 'removed' ? '5 3' : undefined}
        />
        {focused && <Pill x={r.x + r.width / 2} y={r.y - 12} text={`${KIND_LABEL[el.kind]}: ${el.name}`} color={color} className="ov-cmp-pill" testId="compare-focus-label" />}
      </g>
    )
  })
  return <g className="ov-compare" data-testid="compare-overlay">{items}</g>
}
