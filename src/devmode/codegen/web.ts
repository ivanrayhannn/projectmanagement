import { formatColor, isRGBA, type ColorFormat } from '../inspect/color'
import type { PaintInfo } from '../inspect/properties'
import type { RGBA } from '../model/types'
import {
  colorOf,
  crossAlign,
  CSS_ALIGN,
  CSS_JUSTIFY,
  fmt,
  gradientAngle,
  isContainer,
  isRadial,
  isRow,
  mainAlign,
  num,
  paddingNums,
  r2,
  textColor,
  TokenTable,
  visiblePaints,
  type CodeNode,
  type Col,
  type Num,
  type UsedToken,
} from './shared'

// CSS declarations for a code node. The CSS generator prints them; Tailwind maps them to classes.

export interface Decl {
  prop: string
  value: string
  /** Value type, used by Tailwind to pick a type hint for var() values. */
  kind?: 'color' | 'length' | 'number' | 'other'
}

export interface WebCtx {
  tokens: TokenTable
  colorFormat: ColorFormat
}

export const newWebCtx = (colorFormat: ColorFormat = 'hex'): WebCtx => ({ tokens: new TokenTable(), colorFormat })

const cssVar = (t: UsedToken) => `var(--${t.slug})`

export function colorValue(col: Col, ctx: WebCtx): string {
  if (col.t) return cssVar(ctx.tokens.use(col.t, 'color', col.c))
  return formatColor(col.c, ctx.colorFormat)
}

const rawColor = (c: RGBA, ctx: WebCtx) => formatColor(c, ctx.colorFormat)

export function lengthValue(n: Num, ctx: WebCtx): string {
  if (n.t) return cssVar(ctx.tokens.use(n.t, 'dimension', n.v))
  return r2(n.v) === 0 ? '0' : `${fmt(n.v)}px`
}

function numberValue(n: Num, ctx: WebCtx): string {
  if (n.t) return cssVar(ctx.tokens.use(n.t, 'number', n.v))
  return fmt(n.v)
}

/** Value of a token in a CSS custom property definition. */
export function tokenCssValue(t: UsedToken, format: ColorFormat): string {
  const v = t.value
  if (t.kind === 'color' && isRGBA(v)) return formatColor(v, format)
  if (t.kind === 'dimension' && typeof v === 'number') return r2(v) === 0 ? '0' : `${fmt(v)}px`
  if (typeof v === 'number') return fmt(v)
  return JSON.stringify(String(v ?? ''))
}

/** `:root { --slug: value; }` lines for every token used so far (empty when none). */
export function rootVars(ctx: WebCtx, ind = '  '): string[] {
  const list = ctx.tokens.list()
  if (!list.length) return []
  const lines = [':root {']
  for (const t of list) {
    const note = t.ref.collection ? ` /* ${safeComment(t.ref.collection)} / ${safeComment(t.ref.tokenName)} */` : ` /* ${safeComment(t.ref.tokenName)} */`
    lines.push(`${ind}--${t.slug}: ${tokenCssValue(t, ctx.colorFormat)};${note}`)
  }
  lines.push('}')
  return lines
}

export const safeComment = (s: string) => s.replace(/\*\//g, '* /').replace(/\s+/g, ' ').trim()

function boxShorthand(vals: string[]): string {
  const [t, r, b, l] = vals
  if (t === r && r === b && b === l) return t
  if (t === b && r === l) return `${t} ${r}`
  if (r === l) return `${t} ${r} ${b}`
  return `${t} ${r} ${b} ${l}`
}

function gradientCss(n: CodeNode, p: PaintInfo, ctx: WebCtx): string {
  const stops = (p.stops ?? []).map((s) => `${rawColor(s.color, ctx)} ${fmt(s.position * 100)}%`).join(', ')
  if (isRadial(p)) return `radial-gradient(circle, ${stops})`
  return `linear-gradient(${fmt(gradientAngle(n, p))}deg, ${stops})`
}

function backgroundDecls(n: CodeNode, ctx: WebCtx): Decl[] {
  if (n.kind === 'text' || n.kind === 'vector') return []
  const fills = visiblePaints(n.data.appearance.fills)
  if (!fills.length) return []
  if (fills.length === 1 && fills[0].kind === 'solid') {
    const col = colorOf(fills[0])
    return col ? [{ prop: 'background-color', value: colorValue(col, ctx), kind: 'color' }] : []
  }
  if (fills.length === 1 && fills[0].kind === 'gradient') return [{ prop: 'background-image', value: gradientCss(n, fills[0], ctx), kind: 'other' }]
  // Several fills: CSS lists the top-most layer first, FigCraft stores it last.
  const layers = [...fills].reverse().map((p) => {
    if (p.kind === 'gradient') return gradientCss(n, p, ctx)
    if (p.kind === 'image') return 'url("image.png")'
    const col = colorOf(p)
    const c = col ? colorValue(col, ctx) : 'transparent'
    return `linear-gradient(${c}, ${c})`
  })
  return [{ prop: 'background', value: layers.join(', '), kind: 'other' }]
}

function strokeDecls(n: CodeNode, ctx: WebCtx): Decl[] {
  const a = n.data.appearance
  const paint = visiblePaints(a.strokes).find((p) => p.kind === 'solid')
  if (!paint || !a.stroke) return []
  const col = colorOf(paint)
  if (!col) return []
  const color = colorValue(col, ctx)
  const style = a.stroke.dashes.length ? 'dashed' : 'solid'
  const w = num(n, 'strokeWeight', a.stroke.weight)
  const width = lengthValue(w, ctx)
  const sides = a.stroke.sides
  if (sides && !(sides.top === sides.right && sides.right === sides.bottom && sides.bottom === sides.left)) {
    return [
      { prop: 'border-style', value: style },
      { prop: 'border-color', value: color, kind: 'color' },
      { prop: 'border-width', value: boxShorthand([sides.top, sides.right, sides.bottom, sides.left].map((v) => (v ? `${fmt(v)}px` : '0'))), kind: 'length' },
    ]
  }
  if (a.stroke.align === 'inside' || n.kind === 'text') return [{ prop: 'border', value: `${width} ${style} ${color}` }]
  const out: Decl[] = [{ prop: 'outline', value: `${width} ${style} ${color}` }]
  if (a.stroke.align === 'center') out.push({ prop: 'outline-offset', value: w.t ? `calc(${width} / -2)` : `${fmt(-w.v / 2)}px`, kind: 'length' })
  return out
}

function radiusDecls(n: CodeNode, ctx: WebCtx): Decl[] {
  if (n.kind === 'ellipse') return [{ prop: 'border-radius', value: '50%', kind: 'length' }]
  const r = n.data.appearance.radius
  if (!r) return []
  if (r.uniform != null) return [{ prop: 'border-radius', value: lengthValue(num(n, 'radius', r.uniform), ctx), kind: 'length' }]
  const vals = [
    lengthValue(num(n, 'topLeftRadius', r.topLeft), ctx),
    lengthValue(num(n, 'topRightRadius', r.topRight), ctx),
    lengthValue(num(n, 'bottomRightRadius', r.bottomRight), ctx),
    lengthValue(num(n, 'bottomLeftRadius', r.bottomLeft), ctx),
  ]
  return [{ prop: 'border-radius', value: vals.join(' '), kind: 'length' }]
}

function effectDecls(n: CodeNode, ctx: WebCtx): Decl[] {
  const a = n.data.appearance
  const out: Decl[] = []
  const shadows = a.shadows.filter((s) => s.visible)
  if (shadows.length) {
    if (n.kind === 'text') {
      const list = shadows.filter((s) => s.type === 'drop').map((s) => `${fmt(s.x)}px ${fmt(s.y)}px ${fmt(s.blur)}px ${rawColor(s.color, ctx)}`)
      if (list.length) out.push({ prop: 'text-shadow', value: list.join(', ') })
    } else {
      const list = shadows.map((s) => `${s.type === 'inner' ? 'inset ' : ''}${fmt(s.x)}px ${fmt(s.y)}px ${fmt(s.blur)}px ${fmt(s.spread)}px ${rawColor(s.color, ctx)}`)
      out.push({ prop: 'box-shadow', value: list.join(', ') })
    }
  }
  for (const b of a.blurs.filter((x) => x.visible)) {
    out.push({ prop: b.type === 'layer' ? 'filter' : 'backdrop-filter', value: `blur(${fmt(b.radius)}px)` })
  }
  return out
}

function typographyDecls(n: CodeNode, ctx: WebCtx): Decl[] {
  const t = n.data.typography
  if (!t) return []
  const out: Decl[] = [{ prop: 'font-family', value: `"${t.fontFamily.replace(/"/g, '')}", sans-serif` }]
  if (t.italic) out.push({ prop: 'font-style', value: 'italic' })
  out.push({ prop: 'font-weight', value: String(t.fontWeight), kind: 'number' })
  out.push({ prop: 'font-size', value: lengthValue(num(n, 'fontSize', t.fontSize), ctx), kind: 'length' })
  const lhTok = num(n, 'lineHeight', t.lineHeight.px)
  if (lhTok.t) out.push({ prop: 'line-height', value: lengthValue(lhTok, ctx), kind: 'length' })
  else if (t.lineHeight.unit === 'px') out.push({ prop: 'line-height', value: `${fmt(t.lineHeight.value ?? 0)}px`, kind: 'length' })
  else if (t.lineHeight.unit === 'percent') out.push({ prop: 'line-height', value: `${fmt(t.lineHeight.value ?? 0)}%`, kind: 'length' })
  else out.push({ prop: 'line-height', value: 'normal', kind: 'other' })
  const lsTok = num(n, 'letterSpacing', t.letterSpacing.px)
  if (lsTok.t) out.push({ prop: 'letter-spacing', value: lengthValue(lsTok, ctx), kind: 'length' })
  else if (r2(t.letterSpacing.value) !== 0) {
    out.push({
      prop: 'letter-spacing',
      value: t.letterSpacing.unit === 'percent' ? `${fmt(t.letterSpacing.value / 100)}em` : `${fmt(t.letterSpacing.value)}px`,
      kind: 'length',
    })
  }
  const align = t.alignH === 'justified' ? 'justify' : t.alignH
  if (align && align !== 'left') out.push({ prop: 'text-align', value: align })
  const tt = { upper: 'uppercase', lower: 'lowercase', title: 'capitalize' }[t.case]
  if (tt) out.push({ prop: 'text-transform', value: tt })
  if (t.decoration === 'underline') out.push({ prop: 'text-decoration', value: 'underline' })
  else if (t.decoration === 'strikethrough') out.push({ prop: 'text-decoration', value: 'line-through' })
  const col = textColor(n)
  if (col) out.push({ prop: 'color', value: colorValue(col, ctx), kind: 'color' })
  if (n.sizingH === 'hug') out.push({ prop: 'white-space', value: 'nowrap' })
  else if (/\n/.test(t.characters)) out.push({ prop: 'white-space', value: 'pre-line' })
  return out
}

function sizeDecls(n: CodeNode, ctx: WebCtx): Decl[] {
  const out: Decl[] = []
  const parentLayout = n.parent?.layout
  const inFlow = n.placement === 'flow' && parentLayout
  const row = parentLayout ? isRow(parentLayout) : false
  const axis = (sizing: string, horizontal: boolean) => {
    const prop = horizontal ? 'width' : 'height'
    const value = horizontal ? n.width : n.height
    if (sizing === 'fixed') {
      out.push({ prop, value: lengthValue(num(n, horizontal ? 'width' : 'height', value), ctx), kind: 'length' })
    } else if (sizing === 'hug') {
      if (!(n.kind === 'text' && !horizontal)) out.push({ prop, value: 'fit-content', kind: 'length' })
    } else if (sizing === 'fill' && inFlow) {
      const main = horizontal === row
      if (main) out.push({ prop: 'flex', value: '1 1 0', kind: 'other' })
      else out.push({ prop: 'align-self', value: 'stretch' })
    }
  }
  axis(n.sizingH, true)
  axis(n.sizingV, false)
  if (inFlow) {
    const mainSizing = row ? n.sizingH : n.sizingV
    if (mainSizing !== 'fill') out.push({ prop: 'flex-shrink', value: '0', kind: 'number' })
  }
  const s = n.data.layout.sizing
  if (s?.minWidth != null) out.push({ prop: 'min-width', value: `${fmt(s.minWidth)}px`, kind: 'length' })
  if (s?.maxWidth != null) out.push({ prop: 'max-width', value: `${fmt(s.maxWidth)}px`, kind: 'length' })
  if (s?.minHeight != null) out.push({ prop: 'min-height', value: `${fmt(s.minHeight)}px`, kind: 'length' })
  if (s?.maxHeight != null) out.push({ prop: 'max-height', value: `${fmt(s.maxHeight)}px`, kind: 'length' })
  return out
}

function layoutDecls(n: CodeNode, ctx: WebCtx): Decl[] {
  const l = n.layout
  if (!l) return []
  const out: Decl[] = []
  if (l.direction === 'grid') {
    out.push({ prop: 'display', value: 'grid' })
  } else {
    out.push({ prop: 'display', value: 'flex' })
    out.push({ prop: 'flex-direction', value: isRow(l) ? 'row' : 'column' })
    if (l.wrap) out.push({ prop: 'flex-wrap', value: 'wrap' })
    const j = mainAlign(l.mainAlign)
    if (j !== 'start') out.push({ prop: 'justify-content', value: CSS_JUSTIFY[j] })
    out.push({ prop: 'align-items', value: CSS_ALIGN[crossAlign(l.crossAlign)] })
  }
  const gap = num(n, 'gap', l.gap)
  if (mainAlign(l.mainAlign) !== 'between' && (gap.t || r2(gap.v) !== 0)) out.push({ prop: 'gap', value: lengthValue(gap, ctx), kind: 'length' })
  if (l.wrap && l.crossGap != null && r2(l.crossGap) !== r2(l.gap)) {
    out.push({ prop: isRow(l) ? 'row-gap' : 'column-gap', value: `${fmt(l.crossGap)}px`, kind: 'length' })
  }
  const p = paddingNums(n, l.padding)
  if (p.top.t || p.right.t || p.bottom.t || p.left.t || r2(p.top.v) || r2(p.right.v) || r2(p.bottom.v) || r2(p.left.v)) {
    out.push({ prop: 'padding', value: boxShorthand([p.top, p.right, p.bottom, p.left].map((x) => lengthValue(x, ctx))), kind: 'length' })
  }
  return out
}

/** Every CSS declaration for a node, in a stable, readable order. */
export function webDecls(n: CodeNode, ctx: WebCtx): Decl[] {
  const out: Decl[] = []
  if (n.placement === 'absolute') {
    out.push({ prop: 'position', value: 'absolute' })
    out.push({ prop: 'left', value: n.x ? `${fmt(n.x)}px` : '0', kind: 'length' })
    out.push({ prop: 'top', value: n.y ? `${fmt(n.y)}px` : '0', kind: 'length' })
  } else if (isContainer(n) && n.children.length && (n.hasAbsoluteChildren || !n.layout)) {
    out.push({ prop: 'position', value: 'relative' })
  }
  out.push(...layoutDecls(n, ctx))
  out.push(...sizeDecls(n, ctx))
  const stroke = strokeDecls(n, ctx)
  if (n.layout || stroke.some((d) => d.prop.startsWith('border'))) out.push({ prop: 'box-sizing', value: 'border-box' })
  out.push(...backgroundDecls(n, ctx))
  out.push(...stroke)
  out.push(...radiusDecls(n, ctx))
  if (n.data.layout.clipsContent && isContainer(n) && n.children.length) out.push({ prop: 'overflow', value: 'hidden' })
  const op = num(n, 'opacity', n.data.appearance.opacity)
  if (op.t || r2(op.v) < 1) out.push({ prop: 'opacity', value: numberValue(op, ctx), kind: 'number' })
  const blend = n.data.appearance.blend
  if (blend && !/^(normal|passThrough|pass_through)$/i.test(blend)) {
    out.push({ prop: 'mix-blend-mode', value: blend.replace(/([a-z])([A-Z])/g, '$1-$2').replace(/_/g, '-').toLowerCase() })
  }
  out.push(...effectDecls(n, ctx))
  if (n.data.layout.rotation) out.push({ prop: 'transform', value: `rotate(${fmt(-n.data.layout.rotation)}deg)` })
  if (n.kind === 'text') out.push(...typographyDecls(n, ctx))
  return out
}

/** Fill colour of a vector (used for inline SVG). */
export function vectorFill(n: CodeNode, ctx: WebCtx): string {
  const p = visiblePaints(n.data.appearance.fills).find((x) => x.kind === 'solid')
  const col = p && colorOf(p)
  return col ? colorValue(col, ctx) : 'currentColor'
}

export function vectorStroke(n: CodeNode, ctx: WebCtx): { color: string; width: string } | undefined {
  const a = n.data.appearance
  const p = visiblePaints(a.strokes).find((x) => x.kind === 'solid')
  const col = p && colorOf(p)
  if (!col || !a.stroke) return undefined
  return { color: colorValue(col, ctx), width: fmt(a.stroke.weight) }
}
