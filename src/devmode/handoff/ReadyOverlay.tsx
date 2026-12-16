import { useCanvas } from '../canvas/CanvasContext'
import { pillWidth, PILL_H } from '../canvas/overlays/Pill'
import { getNode } from '../model/loader'
import { useStore } from '../store/react'
import { STATUS_LABEL } from './HandoffBadge'
import { getFrameChangeState } from './selectors'

const CHANGED_LABEL = 'Ada perubahan'

const GAP = 6

function fit(text: string, max: number): string {
  if (pillWidth(text) - 10 <= max) return text
  let t = text
  while (t.length > 1 && pillWidth(t + '…') - 10 > max) t = t.slice(0, -1)
  return t.length > 1 ? t + '…' : ''
}

/** Frame name + status chip above every handed-off top-level frame of the current page. */
export function ReadyOverlay() {
  const handoff = useStore((s) => s.handoff)
  const { document: doc, pageId, boundsOf, toScreen } = useCanvas()
  const page = getNode(doc, pageId)
  const items = (page?.children ?? []).filter((id) => handoff[String(id)])
  if (!items.length) return null
  return (
    <g className="ov-ready" data-testid="ready-overlay">
      {items.map((id) => {
        const b = boundsOf(id)
        const n = getNode(doc, id)
        if (!b || !n) return null
        const entry = handoff[String(id)]
        const r = toScreen(b)
        const label = STATUS_LABEL[entry.status]
        const bw = pillWidth(label)
        const changed = getFrameChangeState({ handoff, document: doc }, id) === 'changed'
        const cw = changed ? pillWidth(CHANGED_LABEL) : 0
        const top = Math.round(r.y - GAP - PILL_H)
        const left = Math.round(r.x)
        const nameX = left + bw + GAP + (changed ? cw + 4 : 0)
        const name = fit(n.name, Math.max(0, r.width - (nameX - left)))
        return (
          <g key={id} data-testid="ready-label" data-frame-id={id} data-status={entry.status} data-changed={changed || undefined}>
            <g className={`ov-ready-chip is-${entry.status}`}>
              <rect x={left} y={top} width={bw} height={PILL_H} rx={4} />
              <text x={left + bw / 2} y={top + PILL_H / 2} dy="0.35em" textAnchor="middle">{label}</text>
            </g>
            {changed && (
              <g className="ov-ready-chip is-changed" data-testid="ready-label-changed">
                <rect x={left + bw + 4} y={top} width={cw} height={PILL_H} rx={4} />
                <text x={left + bw + 4 + cw / 2} y={top + PILL_H / 2} dy="0.35em" textAnchor="middle">{CHANGED_LABEL}</text>
              </g>
            )}
            {name && (
              <text className="ov-ready-name" x={nameX} y={top + PILL_H / 2} dy="0.35em">{name}</text>
            )}
          </g>
        )
      })}
    </g>
  )
}
