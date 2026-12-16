import { useId } from 'react'
import { autoLayoutFrameFor, autoLayoutInputFor, autoLayoutSpacing, type SpacingArea } from '../../inspect/autolayout'
import { formatNumber, measureBetween } from '../../inspect/measure'
import type { NodeId } from '../../model/types'
import { useStore } from '../../store/react'
import { useCanvas } from '../CanvasContext'
import { PILL_H, Pill, pillWidth } from './Pill'

// Dev Mode inspection overlays: hover size label, distance lines, auto layout padding/gap shading.
// Everything is computed in page units and drawn in screen space, so strokes and labels keep
// their size at any zoom.

export const MEASURE_COLOR = '#f24822'
export const PADDING_COLOR = '#e5389b'
export const GAP_COLOR = '#8a4dff'
const LABEL_GAP = 6
const MIN_BAND = 4

interface Box { x1: number; y1: number; x2: number; y2: number }
function pillBox(cx: number, cy: number, text: string): Box {
  const w = pillWidth(text)
  return { x1: cx - w / 2, y1: cy - PILL_H / 2, x2: cx + w / 2, y2: cy + PILL_H / 2 }
}
const overlaps = (a: Box, b: Box) => a.x1 < b.x2 && b.x1 < a.x2 && a.y1 < b.y2 && b.y1 < a.y2

/** Hover outline. Dev Mode adds a "W × H" label below the layer (above when near the bottom). */
export function HoverOverlay() {
  const hoverId = useStore((s) => s.hoverId)
  const selection = useStore((s) => s.selection)
  const devMode = useStore((s) => s.devMode)
  const canvasH = useStore((s) => s.canvasSize.height)
  const { boundsOf, toScreen } = useCanvas()
  if (hoverId == null || selection.includes(hoverId)) return null
  const b = boundsOf(hoverId)
  if (!b) return null
  const r = toScreen(b)
  const below = r.y + r.height + LABEL_GAP + PILL_H <= canvasH
  const ly = below ? r.y + r.height + LABEL_GAP + PILL_H / 2 : r.y - LABEL_GAP - PILL_H / 2
  return (
    <g data-testid="hover-overlay">
      <rect className="ov-hover" x={r.x} y={r.y} width={r.width} height={r.height} />
      {devMode && (
        <Pill x={r.x + r.width / 2} y={ly} text={`${formatNumber(b.width)} × ${formatNumber(b.height)}`} color="var(--accent)" testId="hover-size" />
      )}
    </g>
  )
}

/** Distance lines between the single selected layer and the hovered layer. */
export function MeasureOverlay() {
  const hoverId = useStore((s) => s.hoverId)
  const selected = useStore((s) => (s.selection.length === 1 ? s.selection[0] : null))
  const { boundsOf, toScreen, toScreenPoint } = useCanvas()
  if (hoverId == null || selected == null || hoverId === selected) return null
  const a = boundsOf(selected)
  const b = boundsOf(hoverId)
  if (!a || !b) return null
  const m = measureBetween(a, b)
  const hr = toScreen(b)
  return (
    <g className="ov-measure" data-testid="measure-overlay" data-relation={m.relation}>
      <rect className="ov-measure-target" x={hr.x} y={hr.y} width={hr.width} height={hr.height} stroke={MEASURE_COLOR} />
      {m.guides.map((g, i) => {
        const p1 = toScreenPoint(g.x1, g.y1)
        const p2 = toScreenPoint(g.x2, g.y2)
        return <line key={`g${i}`} className="ov-measure-guide" x1={p1.x} y1={p1.y} x2={p2.x} y2={p2.y} stroke={MEASURE_COLOR} />
      })}
      {m.lines.map((l, i) => {
        const p1 = toScreenPoint(l.x1, l.y1)
        const p2 = toScreenPoint(l.x2, l.y2)
        const cap = 4
        const caps =
          l.axis === 'h'
            ? [[p1.x, p1.y - cap, p1.x, p1.y + cap], [p2.x, p2.y - cap, p2.x, p2.y + cap]]
            : [[p1.x - cap, p1.y, p1.x + cap, p1.y], [p2.x - cap, p2.y, p2.x + cap, p2.y]]
        return (
          <g key={`l${i}`} data-testid="measure-line" data-axis={l.axis} data-value={l.value}>
            <line className="ov-measure-line" x1={p1.x} y1={p1.y} x2={p2.x} y2={p2.y} stroke={MEASURE_COLOR} />
            {caps.map(([x1, y1, x2, y2], j) => <line key={j} className="ov-measure-line" x1={x1} y1={y1} x2={x2} y2={y2} stroke={MEASURE_COLOR} />)}
          </g>
        )
      })}
      {/* Labels after all lines so lines never cross a pill. */}
      {m.lines.map((l, i) => {
        const p1 = toScreenPoint(l.x1, l.y1)
        const p2 = toScreenPoint(l.x2, l.y2)
        return <Pill key={`p${i}`} x={(p1.x + p2.x) / 2} y={(p1.y + p2.y) / 2} text={formatNumber(l.value)} color={MEASURE_COLOR} testId="measure-label" />
      })}
    </g>
  )
}

function SpacingShade({ areas, fill, toScreen }: { areas: SpacingArea[]; fill: string; toScreen: (r: SpacingArea['rect']) => SpacingArea['rect'] }) {
  return (
    <>
      {areas.map((a, i) => {
        const r = toScreen(a.rect)
        return <rect key={i} className={`ov-spacing ov-spacing-${a.kind}`} data-testid={`spacing-${a.kind}`} data-side={a.side} data-value={a.value} x={r.x} y={r.y} width={r.width} height={r.height} fill={fill} />
      })}
    </>
  )
}

/** Padding and gap shading for the auto layout frame of the hovered and of the selected layer. */
export function AutoLayoutOverlay() {
  const hoverId = useStore((s) => s.hoverId)
  const selected = useStore((s) => (s.selection.length === 1 ? s.selection[0] : null))
  const { document: doc, boundsOf, toScreen, toScreenPoint } = useCanvas()
  const uid = useId().replace(/:/g, '')
  const frames: NodeId[] = []
  for (const id of [hoverId, selected]) {
    const f = autoLayoutFrameFor(doc, id)
    if (f && !frames.includes(f.id)) frames.push(f.id)
  }
  if (!frames.length) return null
  const padId = `pad-${uid}`
  const gapId = `gap-${uid}`
  const shapes = frames.map((fid) => {
    const input = autoLayoutInputFor(doc, doc.nodes[String(fid)], boundsOf)
    return { fid, spacing: input ? autoLayoutSpacing(input) : { padding: [], gaps: [] } }
  })
  // Labels never cover a distance pill or each other; bands thinner than MIN_BAND px on screen
  // get shading only, so low zoom levels stay readable.
  const placed: Box[] = []
  if (hoverId != null && selected != null && hoverId !== selected) {
    const a = boundsOf(selected)
    const b = boundsOf(hoverId)
    if (a && b) {
      for (const l of measureBetween(a, b).lines) {
        const p1 = toScreenPoint(l.x1, l.y1)
        const p2 = toScreenPoint(l.x2, l.y2)
        placed.push(pillBox((p1.x + p2.x) / 2, (p1.y + p2.y) / 2, formatNumber(l.value)))
      }
    }
  }
  const label = (a: SpacingArea, color: string, key: string) => {
    const r = toScreen(a.rect)
    if (Math.min(r.width, r.height) < MIN_BAND) return null
    const cx = r.x + r.width / 2
    const cy = r.y + r.height / 2
    const text = formatNumber(a.value)
    const box = pillBox(cx, cy, text)
    if (placed.some((p) => overlaps(p, box))) return null
    placed.push(box)
    return <Pill key={key} x={cx} y={cy} text={text} color={color} testId={`spacing-${a.kind}-label`} />
  }
  return (
    <g className="ov-autolayout" data-testid="autolayout-overlay">
      <defs>
        <pattern id={padId} patternUnits="userSpaceOnUse" width={6} height={6} patternTransform="rotate(45)">
          <rect width={6} height={6} fill={PADDING_COLOR} fillOpacity={0.12} />
          <line x1={0} y1={0} x2={0} y2={6} stroke={PADDING_COLOR} strokeOpacity={0.55} strokeWidth={1.5} />
        </pattern>
        <pattern id={gapId} patternUnits="userSpaceOnUse" width={6} height={6} patternTransform="rotate(-45)">
          <rect width={6} height={6} fill={GAP_COLOR} fillOpacity={0.12} />
          <line x1={0} y1={0} x2={0} y2={6} stroke={GAP_COLOR} strokeOpacity={0.55} strokeWidth={1.5} />
        </pattern>
      </defs>
      {shapes.map(({ fid, spacing }) => (
        <g key={fid} data-frame-id={fid}>
          <SpacingShade areas={spacing.padding} fill={`url(#${padId})`} toScreen={toScreen} />
          <SpacingShade areas={spacing.gaps} fill={`url(#${gapId})`} toScreen={toScreen} />
        </g>
      ))}
      {shapes.map(({ fid, spacing }) => (
        <g key={`labels-${fid}`}>
          {spacing.padding.map((a, i) => label(a, PADDING_COLOR, `p${i}`))}
          {spacing.gaps.map((a, i) => label(a, GAP_COLOR, `g${i}`))}
        </g>
      ))}
    </g>
  )
}
