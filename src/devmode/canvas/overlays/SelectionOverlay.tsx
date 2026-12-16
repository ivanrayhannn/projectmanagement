import { useStore } from '../../store/react'
import { useCanvas } from '../CanvasContext'
import type { NodeId } from '../../model/types'

export const HANDLES = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'] as const
export type Handle = (typeof HANDLES)[number]

function handlePos(h: Handle, r: { x: number; y: number; width: number; height: number }) {
  const cx = r.x + r.width / 2
  const cy = r.y + r.height / 2
  const x = h.includes('w') ? r.x : h.includes('e') ? r.x + r.width : cx
  const y = h.includes('n') ? r.y : h.includes('s') ? r.y + r.height : cy
  return { x, y }
}

const CURSORS: Record<Handle, string> = { nw: 'nwse-resize', se: 'nwse-resize', ne: 'nesw-resize', sw: 'nesw-resize', n: 'ns-resize', s: 'ns-resize', e: 'ew-resize', w: 'ew-resize' }

export function HoverOverlay() {
  const hoverId = useStore((s) => s.hoverId)
  const selection = useStore((s) => s.selection)
  const { boundsOf, toScreen } = useCanvas()
  if (hoverId == null || selection.includes(hoverId)) return null
  const b = boundsOf(hoverId)
  if (!b) return null
  const r = toScreen(b)
  return <rect className="ov-hover" x={r.x} y={r.y} width={r.width} height={r.height} />
}

export function SelectionOverlay() {
  const selection = useStore((s) => s.selection)
  const devMode = useStore((s) => s.devMode)
  const editingTextId = useStore((s) => s.editingTextId)
  const { boundsOf, toScreen } = useCanvas()
  const rects = selection
    .map((id: NodeId) => ({ id, b: boundsOf(id) }))
    .filter((x) => !!x.b)
    .map((x) => ({ id: x.id, r: toScreen(x.b!) }))
  if (!rects.length) return null
  const showHandles = !devMode && rects.length === 1 && editingTextId == null
  return (
    <g>
      {rects.map(({ id, r }) => (
        <rect key={id} className="ov-selection" x={r.x} y={r.y} width={r.width} height={r.height} />
      ))}
      {rects.length === 1 && (
        <text className="ov-size-label" x={rects[0].r.x + rects[0].r.width / 2} y={rects[0].r.y + rects[0].r.height + 16} textAnchor="middle">
          {`${Math.round((boundsOf(rects[0].id)!.width) * 100) / 100} × ${Math.round(boundsOf(rects[0].id)!.height * 100) / 100}`}
        </text>
      )}
      {showHandles &&
        HANDLES.map((h) => {
          const p = handlePos(h, rects[0].r)
          return <rect key={h} data-handle={h} className="ov-handle" x={p.x - 4} y={p.y - 4} width={8} height={8} style={{ cursor: CURSORS[h] }} />
        })}
    </g>
  )
}
