// Small rounded label drawn in the screen-space overlay <svg>. Size is constant at any zoom.

const FONT = '600 11px "Inter Variable", Inter, system-ui, sans-serif'
const PAD_X = 5
export const PILL_H = 18

let ctx: CanvasRenderingContext2D | null | undefined
const cache = new Map<string, number>()

export function pillWidth(text: string): number {
  let w = cache.get(text)
  if (w == null) {
    if (ctx === undefined) ctx = typeof document !== 'undefined' ? document.createElement('canvas').getContext('2d') : null
    if (ctx) {
      ctx.font = FONT
      w = ctx.measureText(text).width
    } else {
      w = text.length * 6.5
    }
    cache.set(text, w)
  }
  return Math.ceil(w) + PAD_X * 2
}

export interface PillProps {
  /** Centre of the pill, screen px. */
  x: number
  y: number
  text: string
  color: string
  className?: string
  testId?: string
}

export function Pill({ x, y, text, color, className, testId }: PillProps) {
  const w = pillWidth(text)
  const left = Math.round(x - w / 2)
  const top = Math.round(y - PILL_H / 2)
  return (
    <g className={`ov-pill${className ? ` ${className}` : ''}`} data-testid={testId} data-value={text}>
      <rect x={left} y={top} width={w} height={PILL_H} rx={4} fill={color} />
      <text x={left + w / 2} y={top + PILL_H / 2} dy="0.35em" textAnchor="middle">{text}</text>
    </g>
  )
}
