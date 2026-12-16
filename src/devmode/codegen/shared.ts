import { isRGBA } from '../inspect/color'
import {
  extractInspectData,
  findToken,
  type AutoLayoutInfo,
  type InspectData,
  type PaintInfo,
  type TokenRef,
} from '../inspect/properties'
import { getNode } from '../model/loader'
import type { FigDocument, FigNode, GradientPaint, RGBA, VectorNetwork } from '../model/types'

// Helpers shared by every code generator: a normalized tree of the selected node, safe names,
// layout mapping, rounding and design token bookkeeping. Pure (no DOM, no React).

// ---------------------------------------------------------------------------
// Numbers and names
// ---------------------------------------------------------------------------

/** Round to at most 2 decimals; never returns -0. */
export function r2(v: number): number {
  const n = Math.round((Number.isFinite(v) ? v : 0) * 100) / 100
  return n === 0 ? 0 : n
}

export const fmt = (v: number) => String(r2(v))

function words(name: string): string[] {
  return name
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .split(/[^A-Za-z0-9]+/)
    .filter(Boolean)
}

/** "Btn Cari / Primary" -> "btn-cari-primary". Never empty, never starts with a digit. */
export function slugify(name: string, fallback = 'layer'): string {
  const s = words(name).join('-').toLowerCase()
  if (!s) return fallback
  return /^[0-9]/.test(s) ? `n-${s}` : s
}

/** "btn cari" -> "BtnCari"; identifiers starting with a digit get a prefix. */
export function pascalCase(name: string, fallback = 'Layer'): string {
  const s = words(name).map((w) => w[0].toUpperCase() + w.slice(1).toLowerCase()).join('')
  if (!s) return fallback
  return /^[0-9]/.test(s) ? `${fallback}${s}` : s
}

export function camelCase(name: string, fallback = 'layer'): string {
  const p = pascalCase(name, '')
  if (!p) return fallback
  const c = p[0].toLowerCase() + p.slice(1)
  return /^[0-9]/.test(c) ? `${fallback}${p}` : c
}

export const indent = (level: number, unit = '  ') => unit.repeat(level)

// ---------------------------------------------------------------------------
// Normalized tree
// ---------------------------------------------------------------------------

export type CodeKind = 'frame' | 'group' | 'text' | 'rectangle' | 'ellipse' | 'vector'
export type Sizing = 'fixed' | 'hug' | 'fill'

export interface CodeNode {
  node: FigNode
  data: InspectData
  kind: CodeKind
  name: string
  /** Kebab-case name, unique inside the tree (used for CSS classes and identifiers). */
  slug: string
  children: CodeNode[]
  parent?: CodeNode
  depth: number
  /** Auto layout of this node (containers only). */
  layout?: AutoLayoutInfo
  /** root: the generated element; flow: laid out by the parent's auto layout; absolute: x/y in the parent. */
  placement: 'root' | 'flow' | 'absolute'
  /** Position relative to the parent code node (meaningful for absolute placement). */
  x: number
  y: number
  width: number
  height: number
  sizingH: Sizing
  sizingV: Sizing
  /** True when some child is absolutely positioned (parent needs a positioning context). */
  hasAbsoluteChildren: boolean
}

const CONTAINER_TYPES = new Set(['frame', 'component', 'componentSet', 'instance', 'section'])

function kindOf(n: FigNode): CodeKind {
  if (n.type === 'text') return 'text'
  if (n.type === 'group') return 'group'
  if (CONTAINER_TYPES.has(n.type)) return 'frame'
  if (n.type === 'ellipse') return 'ellipse'
  if (n.type === 'vector' || n.type === 'booleanOperation' || n.type === 'star' || n.type === 'polygon') return 'vector'
  if (n.children?.length) return 'frame'
  return 'rectangle'
}

function normSizing(v: string | undefined): Sizing {
  return v === 'fill' || v === 'hug' ? v : 'fixed'
}

function sizingFor(n: FigNode, data: InspectData, axis: 'h' | 'v'): Sizing {
  const s = data.layout.sizing
  if (s) return normSizing(axis === 'h' ? s.horizontal : s.vertical)
  if (n.type === 'text') {
    if (n.auto_resize === 'widthAndHeight') return 'hug'
    if (n.auto_resize === 'height') return axis === 'v' ? 'hug' : 'fixed'
  }
  return 'fixed'
}

/** Visible children in document order (bottom-most first, i.e. auto layout order). */
export function visibleChildren(doc: FigDocument, n: FigNode): FigNode[] {
  return (n.children ?? []).map((id) => getNode(doc, id)).filter((c): c is FigNode => !!c && c.visible !== false)
}

/** Build the normalized tree for `root`. Invisible descendants are skipped (the root never is). */
export function buildTree(root: FigNode, doc: FigDocument): CodeNode {
  const used = new Map<string, number>()
  const unique = (base: string) => {
    const n = used.get(base) ?? 0
    used.set(base, n + 1)
    return n === 0 ? base : `${base}-${n + 1}`
  }
  const visit = (n: FigNode, parent: CodeNode | undefined, guard: Set<number>): CodeNode => {
    const data = extractInspectData(n, doc)
    const kind = kindOf(n)
    const parentLayout = parent?.layout
    const absolute = !!data.layout.sizing?.absolute
    const placement: CodeNode['placement'] = !parent ? 'root' : parentLayout && !absolute ? 'flow' : 'absolute'
    let sizingH = sizingFor(n, data, 'h')
    let sizingV = sizingFor(n, data, 'v')
    // "fill" only means something inside an auto layout parent.
    if (placement !== 'flow') {
      if (sizingH === 'fill') sizingH = 'fixed'
      if (sizingV === 'fill') sizingV = 'fixed'
    }
    const cn: CodeNode = {
      node: n,
      data,
      kind,
      name: n.name,
      slug: unique(slugify(n.name)),
      children: [],
      parent,
      depth: parent ? parent.depth + 1 : 0,
      layout: kind === 'frame' ? data.layout.autoLayout : undefined,
      placement,
      x: r2(parent ? data.layout.x - (parent.kind === 'group' ? parent.data.layout.x : 0) : 0),
      y: r2(parent ? data.layout.y - (parent.kind === 'group' ? parent.data.layout.y : 0) : 0),
      width: r2(n.width),
      height: r2(n.height),
      sizingH,
      sizingV,
      hasAbsoluteChildren: false,
    }
    if (kind === 'frame' || kind === 'group') {
      guard.add(n.id)
      for (const c of visibleChildren(doc, n)) {
        if (guard.has(c.id)) continue
        const child = visit(c, cn, guard)
        cn.children.push(child)
        if (child.placement === 'absolute') cn.hasAbsoluteChildren = true
      }
    }
    return cn
  }
  return visit(root, undefined, new Set())
}

/** Depth-first, parents before children. */
export function walkTree(root: CodeNode, fn: (n: CodeNode) => void): void {
  fn(root)
  for (const c of root.children) walkTree(c, fn)
}

export const isContainer = (n: CodeNode) => n.kind === 'frame' || n.kind === 'group'

// ---------------------------------------------------------------------------
// Layout mapping
// ---------------------------------------------------------------------------

export type MainAlign = 'start' | 'center' | 'end' | 'between'
export type CrossAlign = 'start' | 'center' | 'end' | 'stretch' | 'baseline'

export function mainAlign(v: string | undefined): MainAlign {
  const s = (v ?? '').toLowerCase()
  if (s.includes('between')) return 'between'
  if (s.includes('center')) return 'center'
  if (s.includes('end') || s === 'max') return 'end'
  return 'start'
}

export function crossAlign(v: string | undefined): CrossAlign {
  const s = (v ?? '').toLowerCase()
  if (s.includes('stretch')) return 'stretch'
  if (s.includes('baseline')) return 'baseline'
  if (s.includes('center')) return 'center'
  if (s.includes('end') || s === 'max') return 'end'
  return 'start'
}

export const isRow = (l: AutoLayoutInfo) => l.direction === 'horizontal'

export const CSS_JUSTIFY: Record<MainAlign, string> = { start: 'flex-start', center: 'center', end: 'flex-end', between: 'space-between' }
export const CSS_ALIGN: Record<CrossAlign, string> = { start: 'flex-start', center: 'center', end: 'flex-end', stretch: 'stretch', baseline: 'baseline' }

/** Equal padding on all sides? */
export function paddingShape(p: { top: number; right: number; bottom: number; left: number }): 'none' | 'all' | 'xy' | 'sides' {
  if (!p.top && !p.right && !p.bottom && !p.left) return 'none'
  if (p.top === p.right && p.right === p.bottom && p.bottom === p.left) return 'all'
  if (p.top === p.bottom && p.left === p.right) return 'xy'
  return 'sides'
}

// ---------------------------------------------------------------------------
// Design tokens
// ---------------------------------------------------------------------------

/** Candidate bound-property names for each codegen value. Compared normalized (see findToken). */
export const TOKEN_KEYS = {
  gap: ['gap', 'itemSpacing', 'spacing'],
  padding: ['padding'],
  paddingTop: ['paddingTop', 'padding_top'],
  paddingRight: ['paddingRight', 'padding_right'],
  paddingBottom: ['paddingBottom', 'padding_bottom'],
  paddingLeft: ['paddingLeft', 'padding_left'],
  radius: ['cornerRadius', 'radius', 'corners', 'radii', 'corner_radius'],
  topLeftRadius: ['topLeftRadius', 'radiusTopLeft'],
  topRightRadius: ['topRightRadius', 'radiusTopRight'],
  bottomRightRadius: ['bottomRightRadius', 'radiusBottomRight'],
  bottomLeftRadius: ['bottomLeftRadius', 'radiusBottomLeft'],
  fontSize: ['fontSize', 'font_size'],
  lineHeight: ['lineHeight', 'line_height'],
  letterSpacing: ['letterSpacing', 'letter_spacing'],
  opacity: ['opacity'],
  width: ['width'],
  height: ['height'],
  strokeWeight: ['strokeWeight', 'stroke_weight', 'strokeWidth'],
  characters: ['characters', 'text'],
} as const

export type TokenKey = keyof typeof TOKEN_KEYS

export const tokenOf = (n: CodeNode, key: TokenKey): TokenRef | undefined => findToken(n.data.tokens, [...TOKEN_KEYS[key]])

/** A number with the token it comes from, when bound. */
export interface Num { v: number; t?: TokenRef }
/** A colour with the token it comes from, when bound. */
export interface Col { c: RGBA; t?: TokenRef }

export function num(n: CodeNode, key: TokenKey, v: number): Num {
  const t = tokenOf(n, key)
  if (t && typeof t.resolvedValue === 'number') return { v: t.resolvedValue, t }
  return t ? { v, t } : { v }
}

export function paddingNums(n: CodeNode, p: AutoLayoutInfo['padding']): { top: Num; right: Num; bottom: Num; left: Num } {
  const all = tokenOf(n, 'padding')
  const side = (key: TokenKey, v: number): Num => {
    const own = num(n, key, v)
    if (own.t) return own
    if (all) return { v: typeof all.resolvedValue === 'number' ? all.resolvedValue : v, t: all }
    return { v }
  }
  return { top: side('paddingTop', p.top), right: side('paddingRight', p.right), bottom: side('paddingBottom', p.bottom), left: side('paddingLeft', p.left) }
}

export const sameNum = (a: Num, b: Num) => r2(a.v) === r2(b.v) && a.t?.id === b.t?.id

export function colorOf(p: PaintInfo): Col | undefined {
  if (p.kind !== 'solid' || !p.color) return undefined
  if (p.token && isRGBA(p.token.resolvedValue)) {
    const tv = p.token.resolvedValue
    return { c: { r: tv.r, g: tv.g, b: tv.b, a: (tv.a ?? 1) * p.opacity }, t: p.token }
  }
  return { c: p.color, t: p.token }
}

export const visiblePaints = (list: PaintInfo[]) => list.filter((p) => p.visible && p.kind !== 'other')

export type TokenValueKind = 'color' | 'dimension' | 'number' | 'string'

export interface UsedToken {
  ref: TokenRef
  slug: string
  camel: string
  kind: TokenValueKind
  /** Value written in the token definition. */
  value: unknown
}

/**
 * Collects the tokens a generator references so it can emit their definitions once
 * (CSS custom properties, a Theme enum, an AppTokens object...). Names come from the token name
 * ("Color/Primary" -> "color-primary" / "colorPrimary"); on a clash between two different tokens
 * the collection name is prefixed.
 */
export class TokenTable {
  private byId = new Map<string, UsedToken>()
  private slugs = new Map<string, string>() // slug -> token id

  use(ref: TokenRef, kind: TokenValueKind, fallback: unknown): UsedToken {
    const key = `${ref.kind}:${ref.id}`
    const hit = this.byId.get(key)
    if (hit) return hit
    let slug = slugify(ref.tokenName, 'token')
    if (this.slugs.has(slug) && this.slugs.get(slug) !== key) slug = slugify(`${ref.collection ?? ref.kind} ${ref.tokenName}`, 'token')
    let i = 2
    const base = slug
    while (this.slugs.has(slug) && this.slugs.get(slug) !== key) slug = `${base}-${i++}`
    this.slugs.set(slug, key)
    const value = tokenValue(ref, kind, fallback)
    const t: UsedToken = { ref, slug, camel: camelCase(slug, 'token'), kind, value }
    this.byId.set(key, t)
    return t
  }

  list(): UsedToken[] {
    return [...this.byId.values()]
  }
}

function tokenValue(ref: TokenRef, kind: TokenValueKind, fallback: unknown): unknown {
  const v = ref.resolvedValue
  if (kind === 'color') return isRGBA(v) ? { ...v, a: v.a ?? 1 } : fallback
  if (kind === 'dimension' || kind === 'number') return typeof v === 'number' ? v : fallback
  return typeof v === 'string' ? v : fallback
}

// ---------------------------------------------------------------------------
// Text
// ---------------------------------------------------------------------------

export function textOf(n: CodeNode): string {
  return n.data.typography?.characters ?? n.node.characters ?? ''
}

export function textColor(n: CodeNode): Col | undefined {
  const fills = visiblePaints(n.data.typography?.fills ?? [])
  for (const f of fills) {
    const c = colorOf(f)
    if (c) return c
  }
  return undefined
}

export const WEIGHT_NAMES: Record<number, string> = {
  100: 'thin', 200: 'extralight', 300: 'light', 400: 'normal', 500: 'medium', 600: 'semibold', 700: 'bold', 800: 'extrabold', 900: 'black',
}

// ---------------------------------------------------------------------------
// Gradients and vectors
// ---------------------------------------------------------------------------

/** CSS gradient angle in degrees (0 = to top, 90 = to right). Defaults to 180 (top to bottom). */
export function gradientAngle(n: CodeNode, p: PaintInfo): number {
  const raw = (n.node.fills ?? [])[p.index] as GradientPaint | undefined
  const h = raw?.handles
  if (Array.isArray(h) && h.length >= 2 && h[0] && h[1]) {
    const dx = (h[1].x - h[0].x) * (n.width || 1)
    const dy = (h[1].y - h[0].y) * (n.height || 1)
    if (dx || dy) {
      const deg = (Math.atan2(dx, -dy) * 180) / Math.PI
      return r2((deg + 360) % 360)
    }
  }
  return 180
}

export const isRadial = (p: PaintInfo) => /radial|diamond/i.test(p.type)

/** Unit start/end points of a gradient for native targets (y down). */
export function gradientPoints(angle: number): { sx: number; sy: number; ex: number; ey: number } {
  const rad = (angle * Math.PI) / 180
  const dx = Math.sin(rad) / 2
  const dy = -Math.cos(rad) / 2
  return { sx: r2(0.5 - dx), sy: r2(0.5 - dy), ex: r2(0.5 + dx), ey: r2(0.5 + dy) }
}

/** SVG path data for a vector network (straight lines and cubic curves). */
export function vectorPath(network: VectorNetwork | undefined): string {
  if (!network?.segments?.length || !network.vertices?.length) return ''
  const v = network.vertices
  const parts: string[] = []
  let last = -1
  let start = -1
  for (const s of network.segments) {
    const a = v[s.a]
    const b = v[s.b]
    if (!a || !b) continue
    if (s.a !== last) {
      parts.push(`M${fmt(a.x)} ${fmt(a.y)}`)
      start = s.a
    }
    const ta = s.ta ?? [0, 0]
    const tb = s.tb ?? [0, 0]
    if (ta[0] || ta[1] || tb[0] || tb[1]) {
      parts.push(`C${fmt(a.x + ta[0])} ${fmt(a.y + ta[1])} ${fmt(b.x + tb[0])} ${fmt(b.y + tb[1])} ${fmt(b.x)} ${fmt(b.y)}`)
    } else {
      parts.push(`L${fmt(b.x)} ${fmt(b.y)}`)
    }
    last = s.b
    if (s.b === start) {
      parts.push('Z')
      last = -1
    }
  }
  return parts.join(' ')
}

/** Short summary of an instance for comments: "Button (Type=Primary) Label=\"Cari\"". */
export function instanceSummary(n: CodeNode): string | undefined {
  const c = n.data.component
  if (!c || c.role !== 'instance') return undefined
  const variant = Object.entries(c.variant).map(([k, v]) => `${k}=${v}`).join(', ')
  const props = c.props
    .filter((p) => p.value !== undefined && !p.isDefault)
    .map((p) => `${p.name}=${JSON.stringify(p.value)}`)
    .join(' ')
  return [c.componentName, variant && `(${variant})`, props].filter(Boolean).join(' ').replace(/\s+/g, ' ')
}

/** Shared opening comment line describing the generated node. */
export function headerNote(root: CodeNode): string {
  return `${root.name} (${root.node.type}, ${fmt(root.width)}×${fmt(root.height)})`.replace(/\s+/g, ' ')
}
