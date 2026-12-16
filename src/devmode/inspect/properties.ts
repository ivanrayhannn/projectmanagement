import { fontWeight, isItalic, letterSpacingPx, lineHeightPx } from '../canvas/render/text'
import { multiply } from '../model/geometry'
import { absoluteBounds, findVariable, getNode, localTransform, resolveVariable } from '../model/loader'
import type { Effect, FigDocument, FigNode, GradientPaint, Matrix, Paint, RGBA, SolidPaint } from '../model/types'
import { isRGBA, withOpacity } from './color'

// Pure extraction of everything the Inspect panel shows (and code generation needs) from a node.
// No React, no DOM: safe to reuse from codegen (T-4) and unit tests.

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

/** A design token used by a property: a bound variable or a shared style. */
export interface TokenRef {
  kind: 'variable' | 'style'
  /** Node property the token is attached to, as stored (e.g. "characters", "fills", "fills/0", "text"). */
  property: string
  /** Variable ID or style ID. */
  id: string
  tokenName: string
  /** Variable collection name (variables only). */
  collection?: string
  mode?: string
  /** variable resolvedType ("string", "color", "float"...) or style type ("fill", "text", "effect"...). */
  valueType: string
  /** Concrete value: string/number/boolean, RGBA for colours, or the style's payload. */
  resolvedValue: unknown
  /** Name of the variable an alias finally points at, when the bound variable is an alias. */
  aliasOf?: string
}

export interface PaintInfo {
  index: number
  kind: 'solid' | 'gradient' | 'image' | 'other'
  /** Raw paint type as stored. */
  type: string
  /** Solid colour with paint opacity folded into alpha. */
  color?: RGBA
  /** Gradient stops (colour includes paint opacity). */
  stops?: { position: number; color: RGBA }[]
  opacity: number
  visible: boolean
  blend: string
  token?: TokenRef
}

export interface ShadowInfo {
  type: 'drop' | 'inner'
  x: number
  y: number
  blur: number
  spread: number
  color: RGBA
  blend: string
  visible: boolean
}

export interface BlurInfo { type: 'layer' | 'background'; radius: number; visible: boolean }

export interface Padding { top: number; right: number; bottom: number; left: number }

export interface AutoLayoutInfo {
  direction: 'horizontal' | 'vertical' | 'grid' | string
  gap: number
  crossGap?: number
  padding: Padding
  mainAlign: string
  crossAlign: string
  wrap: boolean
  strokesIncluded?: boolean
}

export interface SizingInfo {
  horizontal: string
  vertical: string
  absolute: boolean
  minWidth?: number
  maxWidth?: number
  minHeight?: number
  maxHeight?: number
}

export interface LayoutInfo {
  width: number
  height: number
  /** Position relative to the parent (groups don't count, like FigCraft). */
  x: number
  y: number
  /** Axis-aligned bounds in page coordinates. */
  absoluteX: number
  absoluteY: number
  /** Degrees, counter-clockwise positive like Figma; 0 when not rotated. */
  rotation: number
  autoLayout?: AutoLayoutInfo
  /** Present when the node is a child of an auto layout frame or has sizing rules. */
  sizing?: SizingInfo
  clipsContent?: boolean
}

export interface StrokeInfo {
  weight: number
  align: string
  dashes: number[]
  sides?: Padding
}

export interface RadiusInfo {
  /** Set when all four corners are equal. */
  uniform: number | null
  topLeft: number
  topRight: number
  bottomRight: number
  bottomLeft: number
  smoothing: number
}

export interface AppearanceInfo {
  fills: PaintInfo[]
  strokes: PaintInfo[]
  stroke?: StrokeInfo
  radius?: RadiusInfo
  opacity: number
  blend: string
  shadows: ShadowInfo[]
  blurs: BlurInfo[]
}

export interface LineHeightInfo { unit: 'auto' | 'px' | 'percent'; value: number | null; px: number }
export interface LetterSpacingInfo { unit: 'px' | 'percent'; value: number; px: number }

export interface TypographyInfo {
  fontFamily: string
  fontStyle: string
  fontWeight: number
  italic: boolean
  fontSize: number
  lineHeight: LineHeightInfo
  letterSpacing: LetterSpacingInfo
  alignH: string
  alignV: string
  case: string
  decoration: string
  characters: string
  autoResize?: string
  /** Text colour(s): style fills when set, else node fills. */
  fills: PaintInfo[]
  token?: TokenRef
}

export interface ComponentPropInfo {
  name: string
  type: string
  value: unknown
  defaultValue?: unknown
  isDefault: boolean
}

export interface ComponentInfo {
  /** 'instance' for instances; 'main' when the node is itself a component or component set. */
  role: 'instance' | 'main'
  componentId: number | null
  /** Component set name for variants, else the component's own name. */
  componentName: string
  componentSetId?: number
  componentSetName?: string
  /** Name of the variant component (e.g. "Type=Primary"). */
  variantName?: string
  /** Variant properties parsed from "Key=Value, Key2=Value2". */
  variant: Record<string, string>
  props: ComponentPropInfo[]
  overrides: string[]
  description?: string
}

export interface InspectData {
  id: number
  identity: { name: string; type: string; visible: boolean; locked: boolean }
  layout: LayoutInfo
  appearance: AppearanceInfo
  typography?: TypographyInfo
  tokens: TokenRef[]
  component?: ComponentInfo
}

// ---------------------------------------------------------------------------
// Tokens
// ---------------------------------------------------------------------------

/** Lower-case, alphanumerics only: "padding_top" and "paddingTop" both become "paddingtop". */
export const normalizeProp = (p: string) => p.toLowerCase().replace(/[^a-z0-9]/g, '')

interface StyleEntry { id?: string; key?: string; name?: string; type?: string; style_type?: string; [k: string]: unknown }

function findStyle(doc: FigDocument, id: string): StyleEntry | undefined {
  const list = Array.isArray(doc.styles) ? (doc.styles as StyleEntry[]) : []
  return list.find((s) => s && (s.id === id || s.key === id))
}

/** Value carried by a style, whatever its exact shape. */
function styleValue(s: StyleEntry): unknown {
  for (const k of ['paints', 'fills', 'color', 'style', 'text', 'effects', 'value', 'grids']) {
    if (s[k] !== undefined) return s[k]
  }
  return undefined
}

const STYLE_KEY_RE = /^(fill|stroke|text|effect|grid)_?style(_?id)?$/i

/** Style references on a node: `fill_style`, `textStyleId`, ... or a `styles: {fill: id}` map. */
function styleRefs(node: FigNode): { property: string; id: string }[] {
  const out: { property: string; id: string }[] = []
  for (const [k, v] of Object.entries(node)) {
    const m = STYLE_KEY_RE.exec(k)
    if (m && (typeof v === 'string' || typeof v === 'number') && v !== '') out.push({ property: m[1].toLowerCase(), id: String(v) })
  }
  const map = node.styles as Record<string, unknown> | undefined
  if (map && typeof map === 'object' && !Array.isArray(map)) {
    for (const [k, v] of Object.entries(map)) {
      if (typeof v === 'string' || typeof v === 'number') out.push({ property: k.toLowerCase().replace(/s$/, ''), id: String(v) })
    }
  }
  return out
}

export function extractTokens(node: FigNode, doc: FigDocument): TokenRef[] {
  const out: TokenRef[] = []
  for (const [property, raw] of Object.entries(node.bound ?? {})) {
    const varId = typeof raw === 'string' ? raw : (raw as { id?: string } | null)?.id
    if (!varId) continue
    // Name and collection come from the bound variable itself; the value follows aliases.
    const v = findVariable(doc, varId)
    const r = resolveVariable(doc, varId)
    const collection = v && doc.variables.collections.find((c) => c.id === v.collection)
    out.push({
      kind: 'variable',
      property,
      id: varId,
      tokenName: v?.name ?? varId,
      collection: collection?.name ?? r?.collectionName,
      mode: r?.modeName,
      valueType: v?.resolvedType ?? r?.variable.resolvedType ?? 'unknown',
      resolvedValue: r?.value,
      aliasOf: r && v && r.variable.id !== v.id ? r.variable.name : undefined,
    })
  }
  for (const ref of styleRefs(node)) {
    const s = findStyle(doc, ref.id)
    out.push({
      kind: 'style',
      property: ref.property,
      id: ref.id,
      tokenName: s?.name ?? ref.id,
      valueType: String(s?.type ?? s?.style_type ?? ref.property),
      resolvedValue: s ? styleValue(s) : undefined,
    })
  }
  return out
}

/**
 * Token for a property. `keys` are candidate property names, compared normalized, and may
 * match "fills", "fills/0", "fills.0", "fills[0]" via the optional index.
 */
export function findToken(tokens: TokenRef[], keys: string[], index?: number): TokenRef | undefined {
  const wanted = new Set<string>()
  for (const k of keys) {
    const n = normalizeProp(k)
    wanted.add(n)
    if (index != null) wanted.add(n + index)
  }
  return tokens.find((t) => wanted.has(normalizeProp(t.property)))
}

const FILL_KEYS = ['fills', 'fill', 'color', 'paint']
const STROKE_KEYS = ['strokes', 'stroke', 'strokecolor']
const TEXT_KEYS = ['characters', 'text']

// ---------------------------------------------------------------------------
// Appearance
// ---------------------------------------------------------------------------

const isSolidPaint = (p: Paint): p is SolidPaint => p.type === 'solid' && isRGBA((p as SolidPaint).color)

function paintInfo(p: Paint, index: number, tokens: TokenRef[], keys: string[]): PaintInfo {
  const opacity = p.opacity ?? 1
  const base = {
    index,
    type: p.type,
    opacity,
    visible: p.visible !== false,
    blend: (p.blend as string | undefined) ?? 'normal',
    token: findToken(tokens, keys, index),
  }
  if (isSolidPaint(p)) return { ...base, kind: 'solid', color: withOpacity(p.color, opacity) }
  const g = p as GradientPaint
  const stops = g.stops ?? g.gradient_stops
  if (/gradient|linear|radial|angular|diamond/i.test(p.type) && Array.isArray(stops)) {
    return { ...base, kind: 'gradient', stops: stops.map((s) => ({ position: s.position, color: withOpacity(s.color, opacity) })) }
  }
  if (/image/i.test(p.type)) return { ...base, kind: 'image' }
  return { ...base, kind: 'other' }
}

function paints(list: Paint[] | null | undefined, tokens: TokenRef[], keys: string[]): PaintInfo[] {
  return (list ?? []).filter(Boolean).map((p, i) => paintInfo(p, i, tokens, keys))
}

function effectsOf(effects: Effect[] | null | undefined): { shadows: ShadowInfo[]; blurs: BlurInfo[] } {
  const shadows: ShadowInfo[] = []
  const blurs: BlurInfo[] = []
  for (const e of effects ?? []) {
    if (!e) continue
    const visible = e.visible !== false
    if (e.type === 'dropShadow' || e.type === 'innerShadow') {
      shadows.push({
        type: e.type === 'dropShadow' ? 'drop' : 'inner',
        x: e.offset?.[0] ?? 0,
        y: e.offset?.[1] ?? 0,
        blur: e.radius ?? 0,
        spread: e.spread ?? 0,
        color: e.color ?? { r: 0, g: 0, b: 0, a: 0.25 },
        blend: e.blend ?? 'normal',
        visible,
      })
    } else if (e.type === 'layerBlur' || e.type === 'backgroundBlur') {
      blurs.push({ type: e.type === 'layerBlur' ? 'layer' : 'background', radius: e.radius ?? 0, visible })
    }
  }
  return { shadows, blurs }
}

function radiusOf(node: FigNode): RadiusInfo | undefined {
  const c = node.corners
  if (!c || !Array.isArray(c.radii)) return undefined
  const [tl, tr, br, bl] = c.radii.map((v) => v ?? 0)
  if (!tl && !tr && !br && !bl) return undefined
  return {
    uniform: tl === tr && tr === br && br === bl ? tl : null,
    topLeft: tl,
    topRight: tr,
    bottomRight: br,
    bottomLeft: bl,
    smoothing: c.smoothing ?? 0,
  }
}

function appearanceOf(node: FigNode, tokens: TokenRef[], isText: boolean): AppearanceInfo {
  const strokes = paints(node.strokes, tokens, STROKE_KEYS)
  const s = node.stroke
  const { shadows, blurs } = effectsOf(node.effects)
  return {
    // For text the fills are the text colour; Typography reports them, Appearance keeps them too
    // so code generation finds every paint in one place.
    fills: paints(node.fills, tokens, isText ? [...FILL_KEYS, 'textcolor'] : FILL_KEYS),
    strokes,
    // Missing stroke props mean the defaults the renderer uses: 1px, inside, solid.
    stroke: strokes.length
      ? {
          weight: s?.weight ?? 1,
          align: s?.align ?? 'inside',
          dashes: s?.dashes ?? [],
          sides: s?.sides ? { ...s.sides } : undefined,
        }
      : undefined,
    radius: radiusOf(node),
    opacity: node.opacity ?? 1,
    blend: node.blend ?? 'normal',
    shadows,
    blurs,
  }
}

// ---------------------------------------------------------------------------
// Layout
// ---------------------------------------------------------------------------

const round3 = (v: number) => Math.round(v * 1000) / 1000

/** Transform relative to the nearest non-group ancestor. */
function relativeTransform(doc: FigDocument, node: FigNode): Matrix {
  let m = localTransform(node)
  let p = getNode(doc, node.parent)
  const guard = new Set<number>()
  while (p && p.type === 'group' && !guard.has(p.id)) {
    guard.add(p.id)
    m = multiply(localTransform(p), m)
    p = getNode(doc, p.parent)
  }
  return m
}

const num = (v: unknown): number | undefined => (typeof v === 'number' && Number.isFinite(v) ? v : undefined)

function autoLayoutOf(node: FigNode): AutoLayoutInfo | undefined {
  const l = node.layout
  if (!l || !l.mode || l.mode === 'none') return undefined
  const [top, right, bottom, left] = Array.isArray(l.padding) ? l.padding : [0, 0, 0, 0]
  return {
    direction: l.mode,
    gap: l.gap ?? 0,
    crossGap: l.wrap || l.mode === 'grid' ? num(l.cross_gap) : undefined,
    padding: { top: top ?? 0, right: right ?? 0, bottom: bottom ?? 0, left: left ?? 0 },
    mainAlign: l.main_align ?? 'start',
    crossAlign: l.cross_align ?? 'start',
    wrap: !!l.wrap,
    strokesIncluded: l.strokes_included,
  }
}

function sizingOf(node: FigNode): SizingInfo | undefined {
  const c = node.child_layout
  if (!c) return undefined
  return {
    horizontal: c.sizing_h ?? 'fixed',
    vertical: c.sizing_v ?? 'fixed',
    absolute: !!c.absolute,
    minWidth: num(c.min_w),
    maxWidth: num(c.max_w),
    minHeight: num(c.min_h),
    maxHeight: num(c.max_h),
  }
}

function layoutOf(doc: FigDocument, node: FigNode): LayoutInfo {
  const m = relativeTransform(doc, node)
  const abs = absoluteBounds(doc, node.id)
  const rot = round3((-Math.atan2(m[1], m[0]) * 180) / Math.PI)
  return {
    width: node.width,
    height: node.height,
    x: round3(m[4]),
    y: round3(m[5]),
    absoluteX: round3(abs?.x ?? m[4]),
    absoluteY: round3(abs?.y ?? m[5]),
    rotation: rot === 0 ? 0 : rot, // avoid -0
    autoLayout: autoLayoutOf(node),
    sizing: sizingOf(node),
    clipsContent: node.clip,
  }
}

// ---------------------------------------------------------------------------
// Typography
// ---------------------------------------------------------------------------

function typographyOf(node: FigNode, tokens: TokenRef[]): TypographyInfo | undefined {
  if (node.type !== 'text' || !node.style) return undefined
  const s = node.style
  const lh = s.line_height
  const ls = s.letter_spacing
  const styleFills = s.fills && s.fills.length ? s.fills : null
  return {
    fontFamily: s.font_family,
    fontStyle: s.font_style,
    fontWeight: fontWeight(s.font_style ?? ''),
    italic: isItalic(s.font_style ?? ''),
    fontSize: s.font_size,
    lineHeight: !lh || lh.unit === 'auto'
      ? { unit: 'auto', value: null, px: round3(lineHeightPx(s)) }
      : { unit: lh.unit === 'percent' ? 'percent' : 'px', value: lh.value, px: round3(lineHeightPx(s)) },
    letterSpacing: { unit: ls?.unit === 'percent' ? 'percent' : 'px', value: ls?.value ?? 0, px: round3(letterSpacingPx(s)) },
    alignH: node.align_h ?? 'left',
    alignV: node.align_v ?? 'top',
    case: s.case ?? 'original',
    decoration: s.decoration ?? 'none',
    characters: node.characters ?? '',
    autoResize: node.auto_resize,
    fills: paints(styleFills ?? node.fills, tokens, [...FILL_KEYS, 'textcolor']),
    token: findToken(tokens, [...TEXT_KEYS, 'textstyle', 'font', 'typography']),
  }
}

// ---------------------------------------------------------------------------
// Components
// ---------------------------------------------------------------------------

/** "Type=Primary, Size=L" -> { Type: 'Primary', Size: 'L' }. Names without "=" give {}. */
export function parseVariantName(name: string): Record<string, string> {
  const out: Record<string, string> = {}
  for (const part of name.split(',')) {
    const i = part.indexOf('=')
    if (i <= 0) continue
    out[part.slice(0, i).trim()] = part.slice(i + 1).trim()
  }
  return out
}

interface PropDef { type?: string; default?: unknown; defaultValue?: unknown; value?: unknown }

const propValue = (v: unknown): unknown =>
  v && typeof v === 'object' && !Array.isArray(v) && 'value' in (v as object) ? (v as { value: unknown }).value : v

function componentOf(doc: FigDocument, node: FigNode): ComponentInfo | undefined {
  if (node.type === 'instance') {
    const main = getNode(doc, node.component) ?? getNode(doc, node.source)
    const set = main && getNode(doc, main.parent)?.type === 'componentSet' ? getNode(doc, main.parent) : undefined
    const defs = (main?.props ?? {}) as Record<string, PropDef>
    const values = (node.props ?? {}) as Record<string, unknown>
    const names = [...new Set([...Object.keys(defs), ...Object.keys(values)])]
    const props: ComponentPropInfo[] = names.map((name) => {
      const def = defs[name]
      const defaultValue = def && typeof def === 'object' ? def.default ?? def.defaultValue : undefined
      const value = name in values ? propValue(values[name]) : defaultValue
      return { name, type: (def && typeof def === 'object' && def.type) || typeof value, value, defaultValue, isDefault: value === defaultValue }
    })
    return {
      role: 'instance',
      componentId: main?.id ?? null,
      componentName: set?.name ?? main?.name ?? 'Komponen tidak ditemukan',
      componentSetId: set?.id,
      componentSetName: set?.name,
      variantName: set ? main?.name : undefined,
      variant: set && main ? parseVariantName(main.name) : {},
      props,
      overrides: [...(node.overrides ?? [])],
      description: main?.description || set?.description || undefined,
    }
  }
  if (node.type === 'component' || node.type === 'componentSet') {
    const set = node.type === 'component' && getNode(doc, node.parent)?.type === 'componentSet' ? getNode(doc, node.parent) : undefined
    const defs = (node.props ?? {}) as Record<string, PropDef>
    return {
      role: 'main',
      componentId: node.id,
      componentName: set?.name ?? node.name,
      componentSetId: set?.id ?? (node.type === 'componentSet' ? node.id : undefined),
      componentSetName: set?.name ?? (node.type === 'componentSet' ? node.name : undefined),
      variantName: set ? node.name : undefined,
      variant: set ? parseVariantName(node.name) : {},
      props: Object.entries(defs).map(([name, def]) => {
        const d = def && typeof def === 'object' ? def.default ?? def.defaultValue : def
        return { name, type: (def && typeof def === 'object' && def.type) || typeof d, value: d, defaultValue: d, isDefault: true }
      }),
      overrides: [],
      description: node.description || undefined,
    }
  }
  return undefined
}

// ---------------------------------------------------------------------------
// Entry point
// ---------------------------------------------------------------------------

/** Everything Inspect shows for a node. Pure: same input, same output. */
export function extractInspectData(node: FigNode, doc: FigDocument): InspectData {
  const tokens = extractTokens(node, doc)
  const isText = node.type === 'text'
  return {
    id: node.id,
    identity: { name: node.name, type: node.type, visible: node.visible !== false, locked: !!node.locked },
    layout: layoutOf(doc, node),
    appearance: appearanceOf(node, tokens, isText),
    typography: typographyOf(node, tokens),
    tokens,
    component: componentOf(doc, node),
  }
}
