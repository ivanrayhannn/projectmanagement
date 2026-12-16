import type { PaintInfo } from '../inspect/properties'
import type { FigDocument, FigNode, RGBA } from '../model/types'
import {
  buildTree,
  colorOf,
  crossAlign,
  fmt,
  gradientAngle,
  gradientPoints,
  headerNote,
  instanceSummary,
  isContainer,
  isRadial,
  isRow,
  mainAlign,
  num,
  paddingNums,
  pascalCase,
  r2,
  textColor,
  textOf,
  tokenOf,
  TokenTable,
  visiblePaints,
  type CodeNode,
  type Col,
  type Num,
  type UsedToken,
} from './shared'
import type { GenerateOptions, Generator } from './types'

// SwiftUI: HStack/VStack for auto layout, ZStack + .offset for free positioning, modifiers for
// size, fill, stroke, radius, shadow and opacity. Tokens become `Theme.<name>` constants, defined in
// an `enum Theme` emitted above the view.

interface Ctx { tokens: TokenTable }

const ch = (v: number) => {
  const n = Math.round(Math.min(1, Math.max(0, v)) * 255)
  return n === 0 ? '0' : n === 255 ? '1' : `${n} / 255`
}

export function swiftColor(c: RGBA): string {
  const a = r2(c.a ?? 1)
  return `Color(red: ${ch(c.r)}, green: ${ch(c.g)}, blue: ${ch(c.b)}${a < 1 ? `, opacity: ${fmt(a)}` : ''})`
}

const theme = (t: UsedToken) => `Theme.${t.camel}`

function color(col: Col, ctx: Ctx): string {
  return col.t ? theme(ctx.tokens.use(col.t, 'color', col.c)) : swiftColor(col.c)
}

function n(v: Num, ctx: Ctx): string {
  return v.t ? theme(ctx.tokens.use(v.t, 'dimension', v.v)) : fmt(v.v)
}

export const swiftString = (s: string) => `"${s.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n/g, '\\n').replace(/\r/g, '\\r').replace(/\t/g, '\\t')}"`

const WEIGHT: Record<number, string> = { 100: '.thin', 200: '.ultraLight', 300: '.light', 400: '.regular', 500: '.medium', 600: '.semibold', 700: '.bold', 800: '.heavy', 900: '.black' }

function shapeOf(node: CodeNode, ctx: Ctx): string {
  if (node.kind === 'ellipse') return 'Ellipse()'
  const r = node.data.appearance.radius
  if (!r) return 'Rectangle()'
  if (r.uniform != null) return `RoundedRectangle(cornerRadius: ${n(num(node, 'radius', r.uniform), ctx)})`
  return `UnevenRoundedRectangle(topLeadingRadius: ${fmt(r.topLeft)}, bottomLeadingRadius: ${fmt(r.bottomLeft)}, bottomTrailingRadius: ${fmt(r.bottomRight)}, topTrailingRadius: ${fmt(r.topRight)})`
}

function fillStyle(node: CodeNode, p: PaintInfo, ctx: Ctx): string | undefined {
  if (p.kind === 'solid') {
    const col = colorOf(p)
    return col ? color(col, ctx) : undefined
  }
  if (p.kind === 'gradient' && p.stops?.length) {
    const stops = p.stops.map((s) => `.init(color: ${swiftColor(s.color)}, location: ${fmt(s.position)})`).join(', ')
    if (isRadial(p)) return `RadialGradient(stops: [${stops}], center: .center, startRadius: 0, endRadius: ${fmt(Math.max(node.width, node.height) / 2)})`
    const g = gradientPoints(gradientAngle(node, p))
    return `LinearGradient(stops: [${stops}], startPoint: UnitPoint(x: ${fmt(g.sx)}, y: ${fmt(g.sy)}), endPoint: UnitPoint(x: ${fmt(g.ex)}, y: ${fmt(g.ey)}))`
  }
  return undefined
}

const H_ALIGN = { start: '.leading', center: '.center', end: '.trailing' } as const
const V_ALIGN = { start: '.top', center: '.center', end: '.bottom' } as const
const FRAME_ALIGN: Record<string, string> = {
  'start/start': '.topLeading', 'center/start': '.top', 'end/start': '.topTrailing',
  'start/center': '.leading', 'center/center': '.center', 'end/center': '.trailing',
  'start/end': '.bottomLeading', 'center/end': '.bottom', 'end/end': '.bottomTrailing',
}

type A3 = 'start' | 'center' | 'end'
const a3 = (v: string): A3 => (v === 'center' || v === 'end' ? v : 'start')

/** Alignment of a stack's content inside its frame. */
function frameAlignment(node: CodeNode): string | undefined {
  const l = node.layout
  if (!l) return isContainer(node) ? '.topLeading' : undefined
  const main = a3(mainAlign(l.mainAlign) === 'between' ? 'start' : mainAlign(l.mainAlign))
  const cross = a3(crossAlign(l.crossAlign))
  const [h, v] = isRow(l) ? [main, cross] : [cross, main]
  return FRAME_ALIGN[`${h}/${v}`]
}

function sizeModifiers(node: CodeNode, ctx: Ctx): string[] {
  const out: string[] = []
  const fixed: string[] = []
  const fill: string[] = []
  if (node.sizingH === 'fixed') fixed.push(`width: ${n(num(node, 'width', node.width), ctx)}`)
  if (node.sizingV === 'fixed' && node.kind !== 'text') fixed.push(`height: ${n(num(node, 'height', node.height), ctx)}`)
  if (node.sizingH === 'fill') fill.push('maxWidth: .infinity')
  if (node.sizingV === 'fill') fill.push('maxHeight: .infinity')
  const align = node.kind === 'text' ? textFrameAlign(node) : frameAlignment(node)
  if (fixed.length) out.push(`.frame(${[...fixed, ...(align && !fill.length ? [`alignment: ${align}`] : [])].join(', ')})`)
  if (fill.length) out.push(`.frame(${[...fill, ...(align ? [`alignment: ${align}`] : [])].join(', ')})`)
  return out
}

function textFrameAlign(node: CodeNode): string | undefined {
  const a = node.data.typography?.alignH
  return a === 'center' ? '.center' : a === 'right' ? '.trailing' : '.leading'
}

function appearanceModifiers(node: CodeNode, ctx: Ctx, isLeafShape: boolean): string[] {
  const out: string[] = []
  const a = node.data.appearance
  const shape = shapeOf(node, ctx)
  if (!isLeafShape && node.kind !== 'text' && node.kind !== 'vector') {
    // .background(A).background(B) draws B behind A: add top-most fill first.
    for (const p of [...visiblePaints(a.fills)].reverse()) {
      const f = fillStyle(node, p, ctx)
      if (f) out.push(`.background(${shape}.fill(${f}))`)
    }
  }
  const sp = visiblePaints(a.strokes).find((p) => p.kind === 'solid')
  const sc = sp && colorOf(sp)
  if (sc && a.stroke) {
    const w = n(num(node, 'strokeWeight', a.stroke.weight), ctx)
    const dash = a.stroke.dashes.length ? `, style: StrokeStyle(lineWidth: ${w}, dash: [${a.stroke.dashes.map(fmt).join(', ')}])` : ''
    const fn = a.stroke.align === 'inside' && shape !== 'Rectangle()' ? 'strokeBorder' : 'stroke'
    const args = dash ? `${color(sc, ctx)}${dash}` : `${color(sc, ctx)}, lineWidth: ${w}`
    out.push(`.overlay(${shape}.${fn}(${args}))${a.stroke.align === 'outside' ? ' // outside stroke' : ''}`)
  }
  if (node.data.layout.clipsContent && isContainer(node) && node.children.length) out.push(`.clipShape(${shape})`)
  for (const s of a.shadows.filter((x) => x.visible && x.type === 'drop')) {
    out.push(`.shadow(color: ${swiftColor(s.color)}, radius: ${fmt(s.blur / 2)}, x: ${fmt(s.x)}, y: ${fmt(s.y)})`)
  }
  for (const b of a.blurs.filter((x) => x.visible && x.type === 'layer')) out.push(`.blur(radius: ${fmt(b.radius / 2)})`)
  const op = num(node, 'opacity', a.opacity)
  if (op.t || r2(op.v) < 1) out.push(`.opacity(${op.t ? theme(ctx.tokens.use(op.t, 'number', op.v)) : fmt(op.v)})`)
  if (node.data.layout.rotation) out.push(`.rotationEffect(.degrees(${fmt(-node.data.layout.rotation)}), anchor: .topLeading)`)
  return out
}

function textView(node: CodeNode, ctx: Ctx): { head: string; mods: string[] } {
  const t = node.data.typography!
  const tok = tokenOf(node, 'characters')
  const head = tok ? `Text(${theme(ctx.tokens.use(tok, 'string', textOf(node)))})` : `Text(${swiftString(textOf(node))})`
  const mods: string[] = []
  const size = n(num(node, 'fontSize', t.fontSize), ctx)
  mods.push(`.font(.system(size: ${size}, weight: ${WEIGHT[t.fontWeight] ?? '.regular'})) // ${t.fontFamily} ${t.fontStyle}`)
  if (t.italic) mods.push('.italic()')
  if (r2(t.letterSpacing.px)) mods.push(`.kerning(${fmt(t.letterSpacing.px)})`)
  if (t.lineHeight.unit !== 'auto') {
    const extra = r2(t.lineHeight.px - t.fontSize * 1.2)
    if (extra > 0) mods.push(`.lineSpacing(${fmt(extra)})`)
  }
  if (t.alignH === 'center') mods.push('.multilineTextAlignment(.center)')
  else if (t.alignH === 'right') mods.push('.multilineTextAlignment(.trailing)')
  if (t.case === 'upper') mods.push('.textCase(.uppercase)')
  else if (t.case === 'lower') mods.push('.textCase(.lowercase)')
  if (t.decoration === 'underline') mods.push('.underline()')
  else if (t.decoration === 'strikethrough') mods.push('.strikethrough()')
  const col = textColor(node)
  if (col) mods.push(`.foregroundColor(${color(col, ctx)})`)
  if (node.sizingH === 'hug') mods.push('.fixedSize()')
  return { head, mods }
}

const pad = (l: number) => '    '.repeat(l)

function stackOpen(node: CodeNode, ctx: Ctx): string {
  const l = node.layout!
  const between = mainAlign(l.mainAlign) === 'between'
  const spacing = between ? '0' : n(num(node, 'gap', l.gap), ctx)
  const cross = crossAlign(l.crossAlign)
  if (isRow(l)) {
    const al = cross === 'baseline' ? '.firstTextBaseline' : V_ALIGN[a3(cross)]
    return `HStack(alignment: ${al}, spacing: ${spacing})`
  }
  return `VStack(alignment: ${H_ALIGN[a3(cross)]}, spacing: ${spacing})`
}

/** Lines of a view expression (with modifiers), indented at `level`. */
function view(node: CodeNode, ctx: Ctx, level: number): string[] {
  const out: string[] = []
  const inst = instanceSummary(node)
  if (inst) out.push(`${pad(level)}// Instance: ${inst}`)
  let mods: string[] = []
  if (node.kind === 'text') {
    const t = textView(node, ctx)
    out.push(pad(level) + t.head)
    mods = t.mods
  } else if (node.kind === 'vector') {
    out.push(`${pad(level)}Image(${swiftString(node.slug)}) // vector: export as asset`)
    mods.push('.resizable()')
    const fp = visiblePaints(node.data.appearance.fills).find((p) => p.kind === 'solid')
    const fc = fp && colorOf(fp)
    if (fc) mods.push(`.foregroundColor(${color(fc, ctx)})`)
  } else if (!isContainer(node) || !node.children.length) {
    const shape = shapeOf(node, ctx)
    const fills = visiblePaints(node.data.appearance.fills).map((p) => fillStyle(node, p, ctx)).filter((f): f is string => !!f)
    out.push(`${pad(level)}${shape}.fill(${fills[0] ?? 'Color.clear'})`)
    for (const f of fills.slice(1)) mods.push(`.overlay(${shape}.fill(${f}))`)
  } else {
    const flow = node.layout ? node.children.filter((c) => c.placement === 'flow') : []
    const abs = node.layout ? node.children.filter((c) => c.placement === 'absolute') : node.children
    if (node.layout) {
      const between = mainAlign(node.layout.mainAlign) === 'between'
      if (node.layout.wrap) out.push(`${pad(level)}// wrap: SwiftUI stacks do not wrap; use a custom Layout for flow`)
      out.push(`${pad(level)}${stackOpen(node, ctx)} {`)
      flow.forEach((c, i) => {
        if (between && i > 0) out.push(`${pad(level + 1)}Spacer(minLength: 0)`)
        out.push(...view(c, ctx, level + 1))
      })
      out.push(`${pad(level)}}`)
      const p = paddingNums(node, node.layout.padding)
      if (p.top.t || p.right.t || p.bottom.t || p.left.t || r2(p.top.v) || r2(p.right.v) || r2(p.bottom.v) || r2(p.left.v)) {
        mods.push(`.padding(EdgeInsets(top: ${n(p.top, ctx)}, leading: ${n(p.left, ctx)}, bottom: ${n(p.bottom, ctx)}, trailing: ${n(p.right, ctx)}))`)
      }
    } else {
      out.push(`${pad(level)}ZStack(alignment: .topLeading) {`)
      for (const c of abs) out.push(...view(c, ctx, level + 1))
      out.push(`${pad(level)}}`)
    }
    if (node.layout && abs.length) {
      // Absolutely positioned children of an auto layout frame sit on top of the stack.
      mods.push(...sizeModifiers(node, ctx))
      const overlay = [`.overlay(alignment: .topLeading) {`]
      out.push(...mods.map((m) => pad(level) + m))
      mods = []
      out.push(pad(level) + overlay[0])
      for (const c of abs) out.push(...view(c, ctx, level + 1))
      out.push(`${pad(level)}}`)
      mods.push(...appearanceModifiers(node, ctx, false))
      if (node.placement === 'absolute') mods.push(`.offset(x: ${fmt(node.x)}, y: ${fmt(node.y)})`)
      out.push(...mods.map((m) => pad(level) + m))
      return out
    }
  }
  const leaf = !isContainer(node) || !node.children.length
  mods.push(...sizeModifiers(node, ctx))
  mods.push(...appearanceModifiers(node, ctx, leaf && node.kind !== 'text' && node.kind !== 'vector'))
  if (node.placement === 'absolute') mods.push(`.offset(x: ${fmt(node.x)}, y: ${fmt(node.y)})`)
  // Modifiers of a stack line up with its closing brace; a leaf view's are indented under it.
  out.push(...mods.map((m) => pad(leaf ? level + 1 : level) + m))
  return out
}

function themeEnum(tokens: TokenTable): string[] {
  const list = tokens.list()
  if (!list.length) return []
  const lines = ['enum Theme {']
  for (const t of list) {
    const v = t.value
    let decl: string
    if (t.kind === 'color' && v && typeof v === 'object') decl = `static let ${t.camel} = ${swiftColor(v as RGBA)}`
    else if (typeof v === 'number') decl = `static let ${t.camel}: CGFloat = ${fmt(v)}`
    else decl = `static let ${t.camel} = ${swiftString(String(v ?? ''))}`
    lines.push(`    ${decl} // ${t.ref.collection ? `${t.ref.collection} / ` : ''}${t.ref.tokenName}`)
  }
  lines.push('}', '')
  return lines
}

export function generateSwiftUI(node: FigNode, doc: FigDocument, _opts: GenerateOptions = {}): string {
  const root = buildTree(node, doc)
  const ctx: Ctx = { tokens: new TokenTable() }
  const body = view(root, ctx, 2)
  const name = `${pascalCase(root.name, 'Layer')}View`
  return [
    `// ${headerNote(root)}`,
    'import SwiftUI',
    '',
    ...themeEnum(ctx.tokens),
    `struct ${name}: View {`,
    '    var body: some View {',
    ...body,
    '    }',
    '}',
  ].join('\n') + '\n'
}

export const swiftuiGenerator: Generator = {
  id: 'swiftui',
  label: 'SwiftUI',
  language: 'swift',
  generate: generateSwiftUI,
}
