import type { PaintInfo } from '../inspect/properties'
import type { FigDocument, FigNode, RGBA } from '../model/types'
import {
  buildTree,
  colorOf,
  crossAlign,
  fmt,
  gradientAngle,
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

// Jetpack Compose: Row/Column (FlowRow/FlowColumn when wrapping) for auto layout, Box + offset for
// free positioning, Modifier chains for size, background, border, shadow and alpha. Tokens become
// `AppTokens.<name>` constants defined in an `object AppTokens` above the composable (numbers are
// Floats so they work as `.dp` and `.sp`).

interface Ctx { tokens: TokenTable }

const hex2 = (v: number) => Math.round(Math.min(1, Math.max(0, v)) * 255).toString(16).padStart(2, '0').toUpperCase()

export function composeColor(c: RGBA): string {
  return `Color(0x${hex2(c.a ?? 1)}${hex2(c.r)}${hex2(c.g)}${hex2(c.b)})`
}

const tok = (t: UsedToken) => `AppTokens.${t.camel}`

function color(col: Col, ctx: Ctx): string {
  return col.t ? tok(ctx.tokens.use(col.t, 'color', col.c)) : composeColor(col.c)
}

/** Dimension in dp (or sp). Tokens are Floats: AppTokens.x.dp */
function dim(v: Num, ctx: Ctx, unit: 'dp' | 'sp' = 'dp'): string {
  return v.t ? `${tok(ctx.tokens.use(v.t, 'dimension', v.v))}.${unit}` : `${fmt(v.v)}.${unit}`
}

export const kotlinString = (s: string) =>
  `"${s.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\$/g, '\\$').replace(/\n/g, '\\n').replace(/\r/g, '\\r').replace(/\t/g, '\\t')}"`

const WEIGHT: Record<number, string> = {
  100: 'FontWeight.Thin', 200: 'FontWeight.ExtraLight', 300: 'FontWeight.Light', 400: 'FontWeight.Normal', 500: 'FontWeight.Medium',
  600: 'FontWeight.SemiBold', 700: 'FontWeight.Bold', 800: 'FontWeight.ExtraBold', 900: 'FontWeight.Black',
}

function shapeOf(node: CodeNode, ctx: Ctx): string | undefined {
  if (node.kind === 'ellipse') return 'CircleShape'
  const r = node.data.appearance.radius
  if (!r) return undefined
  if (r.uniform != null) return `RoundedCornerShape(${dim(num(node, 'radius', r.uniform), ctx)})`
  return `RoundedCornerShape(topStart = ${fmt(r.topLeft)}.dp, topEnd = ${fmt(r.topRight)}.dp, bottomEnd = ${fmt(r.bottomRight)}.dp, bottomStart = ${fmt(r.bottomLeft)}.dp)`
}

function brushOf(node: CodeNode, p: PaintInfo, ctx: Ctx): string | undefined {
  if (p.kind === 'solid') {
    const col = colorOf(p)
    return col ? color(col, ctx) : undefined
  }
  if (p.kind === 'gradient' && p.stops?.length) {
    const stops = p.stops.map((s) => `${fmt(s.position)}f to ${composeColor(s.color)}`).join(', ')
    if (isRadial(p)) return `Brush.radialGradient(${stops})`
    const angle = gradientAngle(node, p)
    if (angle === 180) return `Brush.verticalGradient(${stops})`
    if (angle === 90) return `Brush.horizontalGradient(${stops})`
    return `Brush.linearGradient(${stops}) /* ${fmt(angle)}deg */`
  }
  return undefined
}

const pad = (l: number) => '    '.repeat(l)

function modifiers(node: CodeNode, ctx: Ctx): string[] {
  const m: string[] = []
  const a = node.data.appearance
  const parent = node.parent?.layout
  if (node.placement === 'absolute') m.push(`.offset(x = ${fmt(node.x)}.dp, y = ${fmt(node.y)}.dp)`)
  // Size
  const w = node.sizingH === 'fixed' ? dim(num(node, 'width', node.width), ctx) : undefined
  const h = node.sizingV === 'fixed' && node.kind !== 'text' ? dim(num(node, 'height', node.height), ctx) : undefined
  if (w && h) m.push(`.size(${w}, ${h})`)
  else if (w) m.push(`.width(${w})`)
  else if (h) m.push(`.height(${h})`)
  const row = parent ? isRow(parent) : false
  if (node.sizingH === 'fill') m.push(parent && row ? '.weight(1f)' : '.fillMaxWidth()')
  if (node.sizingV === 'fill') m.push(parent && !row ? '.weight(1f)' : '.fillMaxHeight()')
  const op = num(node, 'opacity', a.opacity)
  if (op.t) m.push(`.alpha(${tok(ctx.tokens.use(op.t, 'number', op.v))})`)
  else if (r2(op.v) < 1) m.push(`.alpha(${fmt(op.v)}f)`)
  if (node.data.layout.rotation) m.push(`.rotate(${fmt(-node.data.layout.rotation)}f)`)
  const shape = shapeOf(node, ctx)
  const shadow = a.shadows.find((s) => s.visible && s.type === 'drop')
  if (shadow) {
    m.push(`.shadow(elevation = ${fmt(shadow.blur / 2)}.dp${shape ? `, shape = ${shape}` : ''}) // ${fmt(shadow.x)}, ${fmt(shadow.y)}, blur ${fmt(shadow.blur)}, ${composeColor(shadow.color)}`)
  }
  for (const b of a.blurs.filter((x) => x.visible && x.type === 'layer')) m.push(`.blur(${fmt(b.radius / 2)}.dp)`)
  if (node.data.layout.clipsContent && isContainer(node) && node.children.length && shape) m.push(`.clip(${shape})`)
  if (node.kind !== 'text' && node.kind !== 'vector') {
    for (const p of visiblePaints(a.fills)) {
      const b = brushOf(node, p, ctx)
      if (b) m.push(`.background(${b}${shape ? `, ${shape}` : ''})`)
    }
  }
  const sp = visiblePaints(a.strokes).find((p) => p.kind === 'solid')
  const sc = sp && colorOf(sp)
  if (sc && a.stroke) m.push(`.border(${dim(num(node, 'strokeWeight', a.stroke.weight), ctx)}, ${color(sc, ctx)}${shape ? `, ${shape}` : ''})`)
  if (node.layout) {
    const p = paddingNums(node, node.layout.padding)
    if (p.top.t || p.right.t || p.bottom.t || p.left.t || r2(p.top.v) || r2(p.right.v) || r2(p.bottom.v) || r2(p.left.v)) {
      m.push(`.padding(start = ${dim(p.left, ctx)}, top = ${dim(p.top, ctx)}, end = ${dim(p.right, ctx)}, bottom = ${dim(p.bottom, ctx)})`)
    }
  }
  return m
}

/** `modifier = Modifier...` argument, one modifier per line when there are several. */
function modifierArg(mods: string[], level: number): string[] {
  if (!mods.length) return []
  if (mods.length === 1) return [`${pad(level)}modifier = Modifier${withComma(mods[0])}`]
  // A trailing comment on a modifier must stay at the end of its line.
  return [`${pad(level)}modifier = Modifier`, ...mods.map((m, i) => `${pad(level + 1)}${i === mods.length - 1 ? withComma(m) : m}`)]
}

function withComma(m: string): string {
  const i = m.indexOf(' // ')
  return i < 0 ? `${m},` : `${m.slice(0, i)},${m.slice(i)}`
}

function textCall(node: CodeNode, ctx: Ctx, level: number): string[] {
  const t = node.data.typography!
  const tk = tokenOf(node, 'characters')
  let text = tk ? tok(ctx.tokens.use(tk, 'string', textOf(node))) : kotlinString(textOf(node))
  if (t.case === 'upper') text += '.uppercase()'
  else if (t.case === 'lower') text += '.lowercase()'
  const args: string[] = [`text = ${text},`]
  args.push(...modifierArg(modifiers(node, ctx), 0))
  const col = textColor(node)
  if (col) args.push(`color = ${color(col, ctx)},`)
  args.push(`fontSize = ${dim(num(node, 'fontSize', t.fontSize), ctx, 'sp')},`)
  args.push(`fontWeight = ${WEIGHT[t.fontWeight] ?? 'FontWeight.Normal'},`)
  if (t.italic) args.push('fontStyle = FontStyle.Italic,')
  args.push(`fontFamily = FontFamily.Default, // ${t.fontFamily}`)
  if (r2(t.letterSpacing.px)) args.push(`letterSpacing = ${fmt(t.letterSpacing.px)}.sp,`)
  if (t.lineHeight.unit !== 'auto') args.push(`lineHeight = ${dim(num(node, 'lineHeight', t.lineHeight.px), ctx, 'sp')},`)
  if (t.alignH === 'center') args.push('textAlign = TextAlign.Center,')
  else if (t.alignH === 'right') args.push('textAlign = TextAlign.End,')
  else if (t.alignH === 'justified') args.push('textAlign = TextAlign.Justify,')
  if (t.decoration === 'underline') args.push('textDecoration = TextDecoration.Underline,')
  else if (t.decoration === 'strikethrough') args.push('textDecoration = TextDecoration.LineThrough,')
  if (node.sizingH === 'hug') args.push('softWrap = false,')
  return [`${pad(level)}Text(`, ...args.map((a) => pad(level + 1) + a), `${pad(level)})`]
}

function layoutArgs(node: CodeNode, ctx: Ctx): string[] {
  const l = node.layout!
  const main = mainAlign(l.mainAlign)
  const cross = crossAlign(l.crossAlign)
  const gap = dim(num(node, 'gap', l.gap), ctx)
  const row = isRow(l)
  const mainAl = row
    ? { start: '', center: ', Alignment.CenterHorizontally', end: ', Alignment.End' }
    : { start: '', center: ', Alignment.CenterVertically', end: ', Alignment.Bottom' }
  const arrangement = main === 'between' ? 'Arrangement.SpaceBetween' : `Arrangement.spacedBy(${gap}${mainAl[main]})`
  const out: string[] = []
  if (row) {
    out.push(`horizontalArrangement = ${arrangement},`)
    const v = { start: 'Alignment.Top', center: 'Alignment.CenterVertically', end: 'Alignment.Bottom', stretch: 'Alignment.Top', baseline: 'Alignment.CenterVertically' }[cross]
    if (l.wrap) {
      if (l.crossGap != null) out.push(`verticalArrangement = Arrangement.spacedBy(${fmt(l.crossGap)}.dp),`)
    } else out.push(`verticalAlignment = ${v},`)
  } else {
    out.push(`verticalArrangement = ${arrangement},`)
    const hz = { start: 'Alignment.Start', center: 'Alignment.CenterHorizontally', end: 'Alignment.End', stretch: 'Alignment.Start', baseline: 'Alignment.Start' }[cross]
    if (l.wrap) {
      if (l.crossGap != null) out.push(`horizontalArrangement = Arrangement.spacedBy(${fmt(l.crossGap)}.dp),`)
    } else out.push(`horizontalAlignment = ${hz},`)
  }
  return out
}

function call(node: CodeNode, ctx: Ctx, level: number): string[] {
  const out: string[] = []
  const inst = instanceSummary(node)
  if (inst) out.push(`${pad(level)}// Instance: ${inst}`)
  if (node.kind === 'text') return [...out, ...textCall(node, ctx, level)]
  const mods = modifiers(node, ctx)
  if (node.kind === 'vector') {
    const fp = visiblePaints(node.data.appearance.fills).find((p) => p.kind === 'solid')
    const fc = fp && colorOf(fp)
    const args = [`painter = painterResource(id = R.drawable.${node.slug.replace(/-/g, '_')}), // vector: export as drawable`, 'contentDescription = null,', ...modifierArg(mods, 0)]
    if (fc) args.push(`colorFilter = ColorFilter.tint(${color(fc, ctx)}),`)
    return [...out, `${pad(level)}Image(`, ...args.map((a) => pad(level + 1) + a), `${pad(level)})`]
  }
  if (!isContainer(node) || !node.children.length) {
    return [...out, `${pad(level)}Box(`, ...modifierArg(mods, level + 1), `${pad(level)})`]
  }
  const l = node.layout
  const flow = l ? node.children.filter((c) => c.placement === 'flow') : []
  const abs = l ? node.children.filter((c) => c.placement === 'absolute') : node.children
  if (!l) {
    out.push(`${pad(level)}Box(`, ...modifierArg(mods, level + 1), `${pad(level)}) {`)
    for (const c of abs) out.push(...call(c, ctx, level + 1))
    out.push(`${pad(level)}}`)
    return out
  }
  const fn = l.wrap ? (isRow(l) ? 'FlowRow' : 'FlowColumn') : isRow(l) ? 'Row' : 'Column'
  const inner = l.direction === 'grid' ? '// grid layout: consider LazyVerticalGrid' : undefined
  if (abs.length) {
    // Absolutely positioned children sit on top of the stack inside a Box.
    out.push(`${pad(level)}Box {`)
    level++
  }
  if (inner) out.push(pad(level) + inner)
  out.push(`${pad(level)}${fn}(`, ...modifierArg(mods, level + 1), ...layoutArgs(node, ctx).map((a) => pad(level + 1) + a), `${pad(level)}) {`)
  for (const c of flow) out.push(...call(c, ctx, level + 1))
  out.push(`${pad(level)}}`)
  if (abs.length) {
    for (const c of abs) out.push(...call(c, ctx, level))
    level--
    out.push(`${pad(level)}}`)
  }
  return out
}

function tokensObject(tokens: TokenTable): string[] {
  const list = tokens.list()
  if (!list.length) return []
  const lines = ['object AppTokens {']
  for (const t of list) {
    const v = t.value
    let decl: string
    if (t.kind === 'color' && v && typeof v === 'object') decl = `val ${t.camel} = ${composeColor(v as RGBA)}`
    else if (typeof v === 'number') decl = `const val ${t.camel} = ${fmt(v)}f`
    else decl = `const val ${t.camel} = ${kotlinString(String(v ?? ''))}`
    lines.push(`    ${decl} // ${t.ref.collection ? `${t.ref.collection} / ` : ''}${t.ref.tokenName}`)
  }
  lines.push('}', '')
  return lines
}

export function generateCompose(node: FigNode, doc: FigDocument, _opts: GenerateOptions = {}): string {
  const root = buildTree(node, doc)
  const ctx: Ctx = { tokens: new TokenTable() }
  const body = call(root, ctx, 1)
  const name = pascalCase(root.name, 'Layer')
  return [
    `// ${headerNote(root)}`,
    ...tokensObject(ctx.tokens),
    '@Composable',
    `fun ${name}() {`,
    ...body,
    '}',
  ].join('\n') + '\n'
}

export const composeGenerator: Generator = {
  id: 'compose',
  label: 'Compose',
  language: 'kotlin',
  generate: generateCompose,
}
