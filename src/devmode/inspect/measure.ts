import type { Rect } from '../model/types'

// Distance measurement between the selected layer and the hovered layer, in page units.
// Pure geometry: overlays convert the result to screen space.

export interface MeasureLine {
  /** 'h' lines run left-right (horizontal distance), 'v' lines run top-bottom. */
  axis: 'h' | 'v'
  x1: number
  y1: number
  x2: number
  y2: number
  /** Length in page units, rounded to at most 2 decimals. */
  value: number
}

/** Dashed extension from a layer edge to a measure line that does not reach it. */
export interface GuideLine {
  x1: number
  y1: number
  x2: number
  y2: number
}

export type MeasureRelation = 'separate' | 'nested' | 'overlap' | 'same'

export interface Measurement {
  relation: MeasureRelation
  lines: MeasureLine[]
  guides: GuideLine[]
}

export function round2(v: number): number {
  return Math.round(v * 100) / 100
}

const EPS = 1e-6
const right = (r: Rect) => r.x + r.width
const bottom = (r: Rect) => r.y + r.height

export function containsRect(outer: Rect, inner: Rect): boolean {
  return inner.x >= outer.x - EPS && inner.y >= outer.y - EPS && right(inner) <= right(outer) + EPS && bottom(inner) <= bottom(outer) + EPS
}

function hLine(x1: number, x2: number, y: number): MeasureLine {
  const a = Math.min(x1, x2)
  const b = Math.max(x1, x2)
  return { axis: 'h', x1: a, y1: y, x2: b, y2: y, value: round2(b - a) }
}

function vLine(y1: number, y2: number, x: number): MeasureLine {
  const a = Math.min(y1, y2)
  const b = Math.max(y1, y2)
  return { axis: 'v', x1: x, y1: a, x2: x, y2: b, value: round2(b - a) }
}

const nonZero = (l: MeasureLine) => l.value > 0

/**
 * Distances between `a` (selected) and `b` (hovered).
 * - nested: one rect inside the other, 4 lines from each side of the inner rect to the outer rect.
 * - separate: gap between the nearest edges on each axis where they do not overlap. When the
 *   rects do not share a range on the other axis, the line runs at the centre of `a` and a dashed
 *   guide extends `b`'s edge to it.
 * - overlap: partial overlap, distances between matching edges (left-left, right-right, ...).
 */
export function measureBetween(a: Rect, b: Rect): Measurement {
  const same = Math.abs(a.x - b.x) < EPS && Math.abs(a.y - b.y) < EPS && Math.abs(a.width - b.width) < EPS && Math.abs(a.height - b.height) < EPS
  if (same) return { relation: 'same', lines: [], guides: [] }

  const aInB = containsRect(b, a)
  const bInA = containsRect(a, b)
  if (aInB || bInA) {
    const inner = aInB ? a : b
    const outer = aInB ? b : a
    const cx = inner.x + inner.width / 2
    const cy = inner.y + inner.height / 2
    const lines = [
      vLine(outer.y, inner.y, cx), // top
      hLine(right(inner), right(outer), cy), // right
      vLine(bottom(inner), bottom(outer), cx), // bottom
      hLine(outer.x, inner.x, cy), // left
    ].filter(nonZero)
    return { relation: 'nested', lines, guides: [] }
  }

  const sepX = right(a) <= b.x + EPS || right(b) <= a.x + EPS
  const sepY = bottom(a) <= b.y + EPS || bottom(b) <= a.y + EPS
  const lines: MeasureLine[] = []
  const guides: GuideLine[] = []

  if (sepX || sepY) {
    if (sepX) {
      const aLeft = right(a) <= b.x + EPS // a is left of b
      const from = aLeft ? right(a) : a.x
      const to = aLeft ? b.x : right(b)
      const oy1 = Math.max(a.y, b.y)
      const oy2 = Math.min(bottom(a), bottom(b))
      if (oy2 - oy1 > EPS) {
        lines.push(hLine(from, to, (oy1 + oy2) / 2))
      } else {
        const y = a.y + a.height / 2
        lines.push(hLine(from, to, y))
        const edgeY = b.y > y ? b.y : bottom(b)
        guides.push({ x1: to, y1: edgeY, x2: to, y2: y })
      }
    }
    if (sepY) {
      const aAbove = bottom(a) <= b.y + EPS
      const from = aAbove ? bottom(a) : a.y
      const to = aAbove ? b.y : bottom(b)
      const ox1 = Math.max(a.x, b.x)
      const ox2 = Math.min(right(a), right(b))
      if (ox2 - ox1 > EPS) {
        lines.push(vLine(from, to, (ox1 + ox2) / 2))
      } else {
        const x = a.x + a.width / 2
        lines.push(vLine(from, to, x))
        const edgeX = b.x > x ? b.x : right(b)
        guides.push({ x1: edgeX, y1: to, x2: x, y2: to })
      }
    }
    return { relation: 'separate', lines: lines.filter(nonZero), guides }
  }

  // Partial overlap: both ranges intersect, neither rect contains the other.
  const oy = (Math.max(a.y, b.y) + Math.min(bottom(a), bottom(b))) / 2
  const ox = (Math.max(a.x, b.x) + Math.min(right(a), right(b))) / 2
  lines.push(hLine(a.x, b.x, oy), hLine(right(a), right(b), oy), vLine(a.y, b.y, ox), vLine(bottom(a), bottom(b), ox))
  return { relation: 'overlap', lines: lines.filter(nonZero), guides }
}

/** "12" / "12.5" / "12.35": rounded, at most 2 decimals. */
export function formatNumber(v: number): string {
  return String(round2(v))
}
