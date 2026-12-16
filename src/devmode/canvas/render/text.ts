import type { FigNode, TextStyle } from '../../model/types'

// Inter metrics (units per em 2048: ascender 1984, descender -494). Used for "auto" line height
// and baseline placement; other families fall back to the same ratios.
const ASCENT = 0.96875
const DESCENT = 0.2421875
export const AUTO_LINE_HEIGHT = ASCENT + DESCENT

const WEIGHTS: [RegExp, number][] = [
  [/thin|hairline/i, 100], [/extra\s*light|ultra\s*light/i, 200], [/light/i, 300],
  [/medium/i, 500], [/semi\s*bold|demi\s*bold/i, 600], [/extra\s*bold|ultra\s*bold/i, 800],
  [/black|heavy/i, 900], [/bold/i, 700],
]

export function fontWeight(fontStyle: string): number {
  for (const [re, w] of WEIGHTS) if (re.test(fontStyle)) return w
  return 400
}

export function isItalic(fontStyle: string): boolean {
  return /italic|oblique/i.test(fontStyle)
}

export function fontFamilyCss(family: string): string {
  const f = family || 'Inter'
  const variants = f === 'Inter' ? `"Inter Variable", "Inter"` : `"${f}", "${f} Variable"`
  return `${variants}, system-ui, sans-serif`
}

export function lineHeightPx(style: TextStyle): number {
  const lh = style.line_height
  if (!lh || lh.unit === 'auto') return style.font_size * AUTO_LINE_HEIGHT
  if (lh.unit === 'percent') return (style.font_size * lh.value) / 100
  return lh.value
}

export function letterSpacingPx(style: TextStyle): number {
  const ls = style.letter_spacing
  if (!ls) return 0
  return ls.unit === 'percent' ? (style.font_size * ls.value) / 100 : ls.value
}

export function applyCase(text: string, c: string | undefined): string {
  switch (c) {
    case 'upper': return text.toUpperCase()
    case 'lower': return text.toLowerCase()
    case 'title': return text.replace(/\b\p{L}/gu, (m) => m.toUpperCase())
    default: return text
  }
}

export function cssFont(style: TextStyle): string {
  const italic = isItalic(style.font_style) ? 'italic ' : ''
  return `${italic}${fontWeight(style.font_style)} ${style.font_size}px ${fontFamilyCss(style.font_family)}`
}

export type MeasureFn = (text: string, style: TextStyle) => number

let ctx2d: CanvasRenderingContext2D | null | undefined
/** Width of a single line in px. Canvas in the browser, an estimate elsewhere. */
export const measureText: MeasureFn = (text, style) => {
  if (ctx2d === undefined) {
    ctx2d = typeof document !== 'undefined' ? document.createElement('canvas').getContext('2d') : null
  }
  const ls = letterSpacingPx(style) * text.length
  if (!ctx2d) return text.length * style.font_size * 0.55 + ls
  ctx2d.font = cssFont(style)
  return ctx2d.measureText(text).width + ls
}

export interface TextLine { text: string; x: number; baseline: number; width: number }
export interface TextLayout { lines: TextLine[]; lineHeight: number; anchor: 'start' | 'middle' | 'end' }

/** Whether the box width is fixed, so long lines wrap. */
export function wrapsText(node: FigNode): boolean {
  if (node.auto_resize === 'height' || node.auto_resize === 'none') return true
  if (node.auto_resize === 'widthAndHeight') return false
  const h = node.child_layout?.sizing_h
  return h === 'fixed' || h === 'fill'
}

function wrapLine(line: string, maxWidth: number, style: TextStyle, measure: MeasureFn): string[] {
  if (measure(line, style) <= maxWidth + 0.5) return [line]
  const words = line.split(/(\s+)/)
  const out: string[] = []
  let cur = ''
  for (const w of words) {
    const tryLine = cur + w
    if (cur && measure(tryLine.trimEnd(), style) > maxWidth + 0.5) {
      out.push(cur.trimEnd())
      cur = w.trimStart()
    } else {
      cur = tryLine
    }
  }
  if (cur) out.push(cur.trimEnd())
  return out
}

const cache = new Map<string, TextLayout>()
export function clearTextLayoutCache() {
  cache.clear()
}

/** Lay out a text node into lines in its local coordinate space. */
export function layoutText(node: FigNode, measure: MeasureFn = measureText): TextLayout {
  const style = node.style!
  const wraps = wrapsText(node)
  const key = JSON.stringify([node.characters, style, node.width, node.height, node.align_h, node.align_v, wraps])
  const hit = measure === measureText ? cache.get(key) : undefined
  if (hit) return hit

  const text = applyCase(node.characters ?? '', style.case)
  const raw = text.split('\n')
  const lines = wraps ? raw.flatMap((l) => wrapLine(l, node.width, style, measure)) : raw
  const lh = lineHeightPx(style)
  const fs = style.font_size
  const total = lines.length * lh
  const av = node.align_v ?? 'top'
  const top = av === 'center' ? (node.height - total) / 2 : av === 'bottom' ? node.height - total : 0
  const ah = node.align_h ?? 'left'
  const anchor = ah === 'center' ? 'middle' : ah === 'right' ? 'end' : 'start'
  const x = anchor === 'middle' ? node.width / 2 : anchor === 'end' ? node.width : 0
  const layout: TextLayout = {
    lineHeight: lh,
    anchor,
    lines: lines.map((t, i) => ({
      text: t,
      x,
      baseline: top + i * lh + (lh - fs * AUTO_LINE_HEIGHT) / 2 + fs * ASCENT,
      width: 0,
    })),
  }
  if (measure === measureText) {
    if (cache.size > 5000) cache.clear()
    cache.set(key, layout)
  }
  return layout
}
