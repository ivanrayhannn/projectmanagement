import { getNode } from '../model/loader'
import type { FigDocument, FigNode, NodeId, Rect } from '../model/types'
import { round2 } from './measure'

// Padding and gap areas of an auto layout frame, in page units. Pure geometry.

export type Side = 'top' | 'right' | 'bottom' | 'left'

export interface SpacingArea {
  kind: 'padding' | 'gap'
  /** Padding side; absent for gaps. */
  side?: Side
  rect: Rect
  /** Size of the area across its thin direction, rounded to 2 decimals. */
  value: number
}

export interface AutoLayoutInput {
  frame: Rect
  mode: 'horizontal' | 'vertical'
  /** top right bottom left */
  padding: [number, number, number, number]
  /** Children taking part in the flow, page bounds, any order. */
  children: Rect[]
}

export interface AutoLayoutSpacing {
  padding: SpacingArea[]
  gaps: SpacingArea[]
}

export function isAutoLayout(n: FigNode | undefined): boolean {
  const m = n?.layout?.mode
  return m === 'horizontal' || m === 'vertical'
}

/**
 * Padding bands along the frame edges, and the empty space between consecutive children along
 * the main axis. Gaps come from the children's actual positions, so "space between" layouts show
 * the real distance rather than the configured gap value.
 */
export function autoLayoutSpacing(input: AutoLayoutInput): AutoLayoutSpacing {
  const { frame: f, mode } = input
  const [pt, pr, pb, pl] = input.padding.map((v) => Math.max(0, v || 0))
  const padding: SpacingArea[] = []
  const innerH = Math.max(0, f.height - pt - pb)
  if (pt > 0) padding.push({ kind: 'padding', side: 'top', rect: { x: f.x, y: f.y, width: f.width, height: pt }, value: round2(pt) })
  if (pr > 0) padding.push({ kind: 'padding', side: 'right', rect: { x: f.x + f.width - pr, y: f.y + pt, width: pr, height: innerH }, value: round2(pr) })
  if (pb > 0) padding.push({ kind: 'padding', side: 'bottom', rect: { x: f.x, y: f.y + f.height - pb, width: f.width, height: pb }, value: round2(pb) })
  if (pl > 0) padding.push({ kind: 'padding', side: 'left', rect: { x: f.x, y: f.y + pt, width: pl, height: innerH }, value: round2(pl) })

  const horizontal = mode === 'horizontal'
  const sorted = [...input.children].sort((a, b) => (horizontal ? a.x - b.x : a.y - b.y))
  const gaps: SpacingArea[] = []
  // Content box on the cross axis: gap bands span it, like the design tool does.
  const crossStart = horizontal ? f.y + pt : f.x + pl
  const crossSize = horizontal ? innerH : Math.max(0, f.width - pl - pr)
  for (let i = 1; i < sorted.length; i++) {
    const p = sorted[i - 1]
    const c = sorted[i]
    // Wrapped rows: skip pairs that do not share a cross-axis range.
    const crossOverlap = horizontal
      ? Math.min(p.y + p.height, c.y + c.height) - Math.max(p.y, c.y)
      : Math.min(p.x + p.width, c.x + c.width) - Math.max(p.x, c.x)
    if (crossOverlap < 0) continue
    const start = horizontal ? p.x + p.width : p.y + p.height
    const end = horizontal ? c.x : c.y
    const size = end - start
    if (size <= 0) continue
    const rect = horizontal
      ? { x: start, y: crossStart, width: size, height: crossSize }
      : { x: crossStart, y: start, width: crossSize, height: size }
    gaps.push({ kind: 'gap', rect, value: round2(size) })
  }
  return { padding, gaps }
}

/** The auto layout frame to shade for a layer: the layer itself, or else its direct parent. */
export function autoLayoutFrameFor(doc: FigDocument, id: NodeId | null | undefined): FigNode | undefined {
  const n = getNode(doc, id)
  if (!n) return undefined
  if (isAutoLayout(n)) return n
  const p = getNode(doc, n.parent)
  return isAutoLayout(p) ? p : undefined
}

/** Builds the input for autoLayoutSpacing from the document and precomputed page bounds. */
export function autoLayoutInputFor(doc: FigDocument, frame: FigNode, boundsOf: (id: NodeId) => Rect | undefined): AutoLayoutInput | undefined {
  const fb = boundsOf(frame.id)
  if (!fb || !frame.layout || !isAutoLayout(frame)) return undefined
  const children: Rect[] = []
  for (const cid of frame.children ?? []) {
    const c = getNode(doc, cid)
    if (!c || c.visible === false || c.child_layout?.absolute) continue
    const b = boundsOf(cid)
    if (b) children.push(b)
  }
  const pad = frame.layout.padding
  const padding: [number, number, number, number] = Array.isArray(pad) ? [pad[0] ?? 0, pad[1] ?? 0, pad[2] ?? 0, pad[3] ?? 0] : [0, 0, 0, 0]
  return { frame: fb, mode: frame.layout.mode as 'horizontal' | 'vertical', padding, children }
}
