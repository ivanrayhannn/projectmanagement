import { formatNumber } from '../../inspect/measure'
import { useStore } from '../../store/react'
import { PILL_H, Pill } from './Pill'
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

export function SelectionOverlay() {
  const selection = useStore((s) => s.selection)
  const devMode = useStore((s) => s.devMode)
  const editingTextId = useStore((s) => s.editingTextId)
  const canvasH = useStore((s) => s.canvasSize.height)
  const hoverId = useStore((s) => s.hoverId)
  const { boundsOf, toScreen } = useCanvas()
  const rects = selection
    .map((id: NodeId) => ({ id, b: boundsOf(id) }))
    .filter((x) => !!x.b)
    .map((x) => ({ id: x.id, r: toScreen(x.b!) }))
  if (!rects.length) return null
  const showHandles = !devMode && rects.length === 1 && editingTextId == null
  // While Dev Mode measures to another layer the distance pills replace the size label.
  const measuring = devMode && rects.length === 1 && hoverId != null && hoverId !== rects[0].id
  return (
    <g>
      {rects.map(({ id, r }) => (
        <rect key={id} className="ov-selection" x={r.x} y={r.y} width={r.width} height={r.height} />
      ))}
      {rects.length === 1 && !measuring && (() => {
        const b = boundsOf(rects[0].id)!
        const r = rects[0].r
        const below = r.y + r.height + 6 + PILL_H <= canvasH
        return (
          <Pill
            x={r.x + r.width / 2}
            y={below ? r.y + r.height + 6 + PILL_H / 2 : r.y - 6 - PILL_H / 2}
            text={`${formatNumber(b.width)} × ${formatNumber(b.height)}`}
            color="var(--accent)"
            testId="selection-size"
          />
        )
      })()}
      {showHandles &&
        HANDLES.map((h) => {
          const p = handlePos(h, rects[0].r)
          return <rect key={h} data-handle={h} className="ov-handle" x={p.x - 4} y={p.y - 4} width={8} height={8} style={{ cursor: CURSORS[h] }} />
        })}
    </g>
  )
}
