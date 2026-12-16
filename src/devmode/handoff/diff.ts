// Compare a Ready-for-dev snapshot with the live frame. Pure: no store, no DOM.

import { formatColor, isRGBA, type ColorFormat } from '../inspect/color'
import { formatNumber } from '../inspect/measure'
import { absoluteBounds, getNode } from '../model/loader'
import type { Effect, FigDocument, FigNode, NodeId, NodeType, Paint, Rect, RGBA } from '../model/types'
import type { HandoffSnapshot } from './model'

/** How a value is displayed. */
export type ValueType =
  | 'px' | 'deg' | 'percent' | 'number' | 'color' | 'paint' | 'text' | 'bool' | 'enum'
  | 'padding' | 'radius' | 'effect' | 'list' | 'shape' | 'lineHeight' | 'letterSpacing'

export interface PropChange {
  /** Dotted path of the property, e.g. 'width', 'fills[0].color', 'layout.gap', 'transform.x'. */
  path: string
  /** Human label (Indonesian). */
  label: string
  type: ValueType
  before: unknown
  after: unknown
}

export type ElementChangeKind = 'added' | 'removed' | 'modified'

export interface ElementDiff {
  nodeId: NodeId
  name: string
  nodeType: NodeType
  kind: ElementChangeKind
  /** Property changes ('modified' only; empty for added/removed). */
  changes: PropChange[]
  /** Added/removed: number of descendants that came or went with this element. */
  descendants?: number
  /** Bounds in the snapshot (page coordinates at marking time). Removed/modified only. */
  snapshotBounds?: Rect
}

export interface FrameDiff {
  changed: boolean
  elements: ElementDiff[]
  counts: Record<ElementChangeKind, number>
  /**
   * How far the frame moved since the snapshot (current minus snapshot position). Old positions
   * of descendants are drawn shifted by this, so they line up with the frame as it is now.
   */
  frameShift: { dx: number; dy: number }
}

export const EPS = 0.01

export const KIND_LABEL: Record<ElementChangeKind, string> = { added: 'Ditambah', removed: 'Dihapus', modified: 'Diubah' }

// ---------------------------------------------------------------------------
// Equality with float tolerance
// ---------------------------------------------------------------------------

const isNil = (v: unknown) => v === undefined || v === null

/** Deep equality; numbers within EPS are equal, null and undefined are equal. */
export function sameValue(a: unknown, b: unknown): boolean {
  if (typeof a === 'number' && typeof b === 'number') return Math.abs(a - b) < EPS || (Number.isNaN(a) && Number.isNaN(b))
  if (a === b) return true
  if (isNil(a) || isNil(b)) return isNil(a) && isNil(b)
  if (typeof a !== 'object' || typeof b !== 'object') return false
  if (Array.isArray(a) !== Array.isArray(b)) return false
  if (Array.isArray(a)) {
    const bb = b as unknown[]
    return a.length === bb.length && a.every((v, i) => sameValue(v, bb[i]))
  }
  const ao = a as Record<string, unknown>
  const bo = b as Record<string, unknown>
  for (const k of new Set([...Object.keys(ao), ...Object.keys(bo)])) if (!sameValue(ao[k], bo[k])) return false
  return true
}

// ---------------------------------------------------------------------------
// Per-node property comparison
// ---------------------------------------------------------------------------

type Ctx = { out: PropChange[] }

function cmp(ctx: Ctx, path: string, label: string, type: ValueType, before: unknown, after: unknown) {
  if (!sameValue(before, after)) ctx.out.push({ path, label, type, before: before ?? null, after: after ?? null })
}

const matrix = (n: FigNode) => n.transform ?? [1, 0, 0, 1, 0, 0]
const rotation = (n: FigNode) => {
  const [a, b] = matrix(n)
  const deg = (Math.atan2(b, a) * 180) / Math.PI
  return Math.abs(deg) < 1e-6 ? 0 : deg
}

const paints = (p: Paint[] | null | undefined): Paint[] => (Array.isArray(p) ? p : [])

function comparePaints(ctx: Ctx, base: string, label: string, before: Paint[] | null | undefined, after: Paint[] | null | undefined) {
  const a = paints(before)
  const b = paints(after)
  const many = Math.max(a.length, b.length) > 1
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const pa = a[i]
    const pb = b[i]
    const l = many ? `${label} ${i + 1}` : label
    const path = `${base}[${i}]`
    if (!pa || !pb || pa.type !== pb.type || pa.type !== 'solid') {
      cmp(ctx, path, l, 'paint', pa, pb)
      continue
    }
    cmp(ctx, `${path}.color`, l, 'color', (pa as { color: RGBA }).color, (pb as { color: RGBA }).color)
    cmp(ctx, `${path}.opacity`, `${l} opacity`, 'percent', pa.opacity ?? 1, pb.opacity ?? 1)
    cmp(ctx, `${path}.visible`, `${l} terlihat`, 'bool', pa.visible ?? true, pb.visible ?? true)
  }
}

const EFFECT_LABEL: Record<string, string> = { dropShadow: 'Drop shadow', innerShadow: 'Inner shadow', layerBlur: 'Layer blur', backgroundBlur: 'Background blur' }

function compareEffects(ctx: Ctx, before: Effect[] | null | undefined, after: Effect[] | null | undefined) {
  const a = Array.isArray(before) ? before : []
  const b = Array.isArray(after) ? after : []
  const many = Math.max(a.length, b.length) > 1
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    cmp(ctx, `effects[${i}]`, many ? `Efek ${i + 1}` : 'Efek', 'effect', a[i], b[i])
  }
}

const layoutOf = (n: FigNode) => n.layout ?? null
const isAuto = (n: FigNode) => !!n.layout && n.layout.mode !== 'none'

/** Property changes between two versions of the same node (snapshot vs live). */
export function diffNodeProps(before: FigNode, after: FigNode, names: { before: (id: NodeId | undefined) => string; after: (id: NodeId | undefined) => string } = { before: (id) => `#${id}`, after: (id) => `#${id}` }): PropChange[] {
  const ctx: Ctx = { out: [] }
  const ta = matrix(before)
  const tb = matrix(after)

  cmp(ctx, 'name', 'Nama', 'text', before.name, after.name)
  if (before.parent !== after.parent) cmp(ctx, 'parent', 'Induk', 'text', names.before(before.parent), names.after(after.parent))
  cmp(ctx, 'transform.x', 'Posisi X', 'px', ta[4], tb[4])
  cmp(ctx, 'transform.y', 'Posisi Y', 'px', ta[5], tb[5])
  cmp(ctx, 'width', 'Lebar', 'px', before.width, after.width)
  cmp(ctx, 'height', 'Tinggi', 'px', before.height, after.height)
  cmp(ctx, 'rotation', 'Rotasi', 'deg', rotation(before), rotation(after))
  cmp(ctx, 'visible', 'Visibilitas', 'bool', before.visible ?? true, after.visible ?? true)
  cmp(ctx, 'opacity', 'Opacity', 'percent', before.opacity ?? 1, after.opacity ?? 1)
  cmp(ctx, 'blend', 'Blend', 'enum', before.blend ?? 'normal', after.blend ?? 'normal')
  cmp(ctx, 'clip', 'Clip konten', 'bool', before.clip ?? false, after.clip ?? false)

  comparePaints(ctx, 'fills', 'Fill', before.fills, after.fills)
  comparePaints(ctx, 'strokes', 'Stroke', before.strokes, after.strokes)
  const hasStroke = paints(before.strokes).length > 0 || paints(after.strokes).length > 0
  if (hasStroke) {
    cmp(ctx, 'stroke.weight', 'Tebal stroke', 'px', before.stroke?.weight ?? 1, after.stroke?.weight ?? 1)
    cmp(ctx, 'stroke.align', 'Posisi stroke', 'enum', before.stroke?.align ?? 'inside', after.stroke?.align ?? 'inside')
    cmp(ctx, 'stroke.sides', 'Sisi stroke', 'padding', before.stroke?.sides ?? null, after.stroke?.sides ?? null)
    cmp(ctx, 'stroke.dashes', 'Garis putus', 'list', before.stroke?.dashes?.length ? before.stroke.dashes : null, after.stroke?.dashes?.length ? after.stroke.dashes : null)
  }
  cmp(ctx, 'corners.radii', 'Radius', 'radius', before.corners?.radii ?? [0, 0, 0, 0], after.corners?.radii ?? [0, 0, 0, 0])
  cmp(ctx, 'corners.smoothing', 'Corner smoothing', 'percent', before.corners?.smoothing ?? 0, after.corners?.smoothing ?? 0)
  compareEffects(ctx, before.effects, after.effects)

  // Text
  if (before.type === 'text' || after.type === 'text') {
    cmp(ctx, 'characters', 'Teks', 'text', before.characters ?? '', after.characters ?? '')
    const sa = before.style
    const sb = after.style
    cmp(ctx, 'style.font_family', 'Font', 'text', sa?.font_family, sb?.font_family)
    cmp(ctx, 'style.font_style', 'Gaya font', 'text', sa?.font_style, sb?.font_style)
    cmp(ctx, 'style.font_size', 'Ukuran font', 'px', sa?.font_size, sb?.font_size)
    cmp(ctx, 'style.line_height', 'Line height', 'lineHeight', sa?.line_height, sb?.line_height)
    cmp(ctx, 'style.letter_spacing', 'Letter spacing', 'letterSpacing', sa?.letter_spacing, sb?.letter_spacing)
    cmp(ctx, 'style.decoration', 'Dekorasi', 'enum', sa?.decoration ?? 'none', sb?.decoration ?? 'none')
    cmp(ctx, 'style.case', 'Kapitalisasi', 'enum', sa?.case ?? 'original', sb?.case ?? 'original')
    comparePaints(ctx, 'style.fills', 'Warna teks', sa?.fills, sb?.fills)
    cmp(ctx, 'align_h', 'Perataan horizontal', 'enum', before.align_h ?? 'left', after.align_h ?? 'left')
    cmp(ctx, 'align_v', 'Perataan vertikal', 'enum', before.align_v ?? 'top', after.align_v ?? 'top')
    cmp(ctx, 'auto_resize', 'Auto resize', 'enum', before.auto_resize ?? 'none', after.auto_resize ?? 'none')
  }

  // Auto layout
  const la = layoutOf(before)
  const lb = layoutOf(after)
  cmp(ctx, 'layout.mode', 'Auto layout', 'enum', la?.mode ?? 'none', lb?.mode ?? 'none')
  if (isAuto(before) || isAuto(after)) {
    cmp(ctx, 'layout.wrap', 'Wrap', 'bool', la?.wrap ?? false, lb?.wrap ?? false)
    cmp(ctx, 'layout.gap', 'Gap', 'px', la?.gap ?? 0, lb?.gap ?? 0)
    cmp(ctx, 'layout.cross_gap', 'Gap baris', 'px', la?.cross_gap ?? 0, lb?.cross_gap ?? 0)
    cmp(ctx, 'layout.padding', 'Padding', 'padding', la?.padding ?? [0, 0, 0, 0], lb?.padding ?? [0, 0, 0, 0])
    cmp(ctx, 'layout.main_align', 'Align utama', 'enum', la?.main_align, lb?.main_align)
    cmp(ctx, 'layout.cross_align', 'Align silang', 'enum', la?.cross_align, lb?.cross_align)
  }
  const ca = before.child_layout
  const cb = after.child_layout
  if (ca || cb) {
    cmp(ctx, 'child_layout.sizing_h', 'Sizing horizontal', 'enum', ca?.sizing_h ?? 'fixed', cb?.sizing_h ?? 'fixed')
    cmp(ctx, 'child_layout.sizing_v', 'Sizing vertikal', 'enum', ca?.sizing_v ?? 'fixed', cb?.sizing_v ?? 'fixed')
    cmp(ctx, 'child_layout.absolute', 'Posisi absolut', 'bool', ca?.absolute ?? false, cb?.absolute ?? false)
    for (const [k, l] of [['min_w', 'Lebar min'], ['max_w', 'Lebar maks'], ['min_h', 'Tinggi min'], ['max_h', 'Tinggi maks']] as const) {
      cmp(ctx, `child_layout.${k}`, l, 'px', ca?.[k] ?? null, cb?.[k] ?? null)
    }
  }

  // Components / instances
  if (before.component !== after.component) cmp(ctx, 'component', 'Komponen', 'text', names.before(before.component), names.after(after.component))
  const pa = before.props ?? {}
  const pb = after.props ?? {}
  for (const k of [...new Set([...Object.keys(pa), ...Object.keys(pb)])].sort()) {
    cmp(ctx, `props.${k}`, `Properti "${k.replace(/#[\w:]+$/, '')}"`, 'text', propValue(pa[k]), propValue(pb[k]))
  }
  cmp(ctx, 'overrides', 'Override', 'list', before.overrides?.length ? before.overrides : null, after.overrides?.length ? after.overrides : null)

  // Geometry of vectors
  if (!sameValue(before.network, after.network)) cmp(ctx, 'network', 'Bentuk vektor', 'shape', before.network, after.network)
  for (const [k, l] of [['start', 'Sudut awal'], ['sweep', 'Sapuan'], ['inner', 'Radius dalam']] as const) {
    cmp(ctx, k, l, 'number', before[k] ?? null, after[k] ?? null)
  }
  return ctx.out
}

/** Instance props are stored either as raw values or as {type, value}. */
function propValue(v: unknown): unknown {
  if (v && typeof v === 'object' && 'value' in (v as object)) return (v as { value: unknown }).value
  return v
}

// ---------------------------------------------------------------------------
// Frame diff
// ---------------------------------------------------------------------------

function collect(nodes: Record<string, FigNode>, rootId: NodeId): NodeId[] {
  const out: NodeId[] = []
  const seen = new Set<NodeId>()
  const visit = (id: NodeId) => {
    if (seen.has(id)) return
    const n = nodes[String(id)]
    if (!n) return
    seen.add(id)
    out.push(id)
    for (const c of n.children ?? []) visit(c)
  }
  visit(rootId)
  return out
}

const countDesc = (nodes: Record<string, FigNode>, id: NodeId) => collect(nodes, id).length - 1

/** Document view over the snapshot, so loader helpers (absoluteBounds...) work on it. */
export function snapshotDocument(snapshot: HandoffSnapshot, doc: FigDocument): FigDocument {
  return { ...doc, nodes: snapshot.nodes }
}

/**
 * Compare the snapshot of a frame with the same frame in `doc`. Elements are matched by id.
 * Added/removed subtrees are reported once, at their top node. Order: live tree order, then
 * removed elements in snapshot order.
 */
export function diffFrame(snapshot: HandoffSnapshot, doc: FigDocument): FrameDiff {
  const rootId = snapshot.rootId
  const snapNodes = snapshot.nodes
  const snapDoc = snapshotDocument(snapshot, doc)
  const liveIds = getNode(doc, rootId) ? collect(doc.nodes, rootId) : []
  const liveSet = new Set(liveIds)
  const snapIds = collect(snapNodes, rootId)
  const snapSet = new Set(snapIds)
  const names = {
    before: (id: NodeId | undefined) => (id == null ? '—' : snapNodes[String(id)]?.name ?? getNode(doc, id)?.name ?? `#${id}`),
    after: (id: NodeId | undefined) => (id == null ? '—' : getNode(doc, id)?.name ?? `#${id}`),
  }
  const elements: ElementDiff[] = []

  for (const id of liveIds) {
    const live = getNode(doc, id)!
    const old = snapNodes[String(id)]
    if (!old || !snapSet.has(id)) {
      // Report only the top of an added subtree.
      if (live.parent != null && liveSet.has(live.parent) && !snapSet.has(live.parent)) continue
      elements.push({ nodeId: id, name: live.name, nodeType: live.type, kind: 'added', changes: [], descendants: countDesc(doc.nodes, id) })
      continue
    }
    const changes = diffNodeProps(old, live, names)
    const oldKids = (old.children ?? []).filter((c) => liveSet.has(c) && getNode(doc, c)?.parent === id)
    const newKids = (live.children ?? []).filter((c) => snapSet.has(c) && snapNodes[String(c)]?.parent === id)
    if (oldKids.length === newKids.length && oldKids.some((c, i) => c !== newKids[i])) {
      changes.push({ path: 'children', label: 'Urutan layer', type: 'list', before: oldKids.map(names.before), after: newKids.map(names.after) })
    }
    if (changes.length) {
      elements.push({ nodeId: id, name: live.name, nodeType: live.type, kind: 'modified', changes, snapshotBounds: absoluteBounds(snapDoc, id) ?? undefined })
    }
  }
  for (const id of snapIds) {
    if (liveSet.has(id)) continue
    const old = snapNodes[String(id)]
    if (old.parent != null && snapSet.has(old.parent) && !liveSet.has(old.parent)) continue
    elements.push({ nodeId: id, name: old.name, nodeType: old.type, kind: 'removed', changes: [], descendants: countDesc(snapNodes, id), snapshotBounds: absoluteBounds(snapDoc, id) ?? undefined })
  }

  const counts = { added: 0, removed: 0, modified: 0 }
  for (const e of elements) counts[e.kind]++
  const now = getNode(doc, rootId) ? absoluteBounds(doc, rootId) : null
  const then = absoluteBounds(snapDoc, rootId)
  const frameShift = now && then ? { dx: now.x - then.x, dy: now.y - then.y } : { dx: 0, dy: 0 }
  return { changed: elements.length > 0, elements, counts, frameShift }
}

// ---------------------------------------------------------------------------
// Formatting
// ---------------------------------------------------------------------------

const ENUM_LABEL: Record<string, string> = {
  none: 'Tidak ada', horizontal: 'Horizontal', vertical: 'Vertikal', grid: 'Grid',
  fixed: 'Fixed', hug: 'Hug', fill: 'Fill', inside: 'Inside', center: 'Center', outside: 'Outside',
  left: 'Kiri', right: 'Kanan', top: 'Atas', bottom: 'Bawah', justified: 'Rata kiri-kanan',
  start: 'Start', end: 'End', spaceBetween: 'Space between', space_between: 'Space between', baseline: 'Baseline', stretch: 'Stretch',
  underline: 'Underline', strikethrough: 'Strikethrough', original: 'Asli', upper: 'HURUF BESAR', lower: 'huruf kecil', title: 'Judul',
  height: 'Tinggi otomatis', widthAndHeight: 'Lebar & tinggi otomatis', normal: 'Normal',
}

const pxs = (v: number) => `${formatNumber(v)}px`
const truncate = (s: string, max = 80) => (s.length > max ? `${s.slice(0, max - 1)}…` : s)

function paintText(p: unknown, format: ColorFormat): string {
  if (!p || typeof p !== 'object') return '—'
  const paint = p as Paint & { color?: RGBA }
  const hidden = paint.visible === false ? ' (tersembunyi)' : ''
  const op = paint.opacity != null && paint.opacity < 1 ? ` ${formatNumber(paint.opacity * 100)}%` : ''
  if (paint.type === 'solid' && isRGBA(paint.color)) return `${formatColor({ ...paint.color, a: paint.color.a ?? 1 }, format)}${op}${hidden}`
  const t = String(paint.type)
  const kind = t.toLowerCase().includes('gradient') || t === 'linear' || t === 'radial' ? `Gradient ${t.replace(/^gradient/i, '').toLowerCase() || ''}`.trim() : t === 'image' ? 'Gambar' : t
  return `${kind}${op}${hidden}`
}

function effectText(e: unknown, format: ColorFormat): string {
  if (!e || typeof e !== 'object') return '—'
  const ef = e as Effect
  const label = EFFECT_LABEL[ef.type] ?? ef.type
  const hidden = ef.visible === false ? ' (tersembunyi)' : ''
  if (ef.type === 'layerBlur' || ef.type === 'backgroundBlur') return `${label} ${pxs(ef.radius ?? 0)}${hidden}`
  const [x, y] = ef.offset ?? [0, 0]
  const color = isRGBA(ef.color) ? ` ${formatColor({ ...ef.color, a: ef.color.a ?? 1 }, format)}` : ''
  return `${label} ${pxs(x)} ${pxs(y)} ${pxs(ef.radius ?? 0)} ${pxs(ef.spread ?? 0)}${color}${hidden}`
}

function boxText(v: unknown): string {
  let t: number, r: number, b: number, l: number
  if (Array.isArray(v)) [t, r, b, l] = v as number[]
  else if (v && typeof v === 'object') ({ top: t, right: r, bottom: b, left: l } = v as { top: number; right: number; bottom: number; left: number })
  else return '—'
  const f = (n: number) => (Math.abs(n) < EPS ? '0' : pxs(n))
  if (sameValue(t, r) && sameValue(r, b) && sameValue(b, l)) return f(t)
  if (sameValue(t, b) && sameValue(r, l)) return `${f(t)} ${f(r)}`
  return `${f(t)} ${f(r)} ${f(b)} ${f(l)}`
}

/** Display string for one side of a PropChange. */
export function formatChangeValue(type: ValueType, v: unknown, format: ColorFormat = 'hex'): string {
  if (v === null || v === undefined) return '—'
  switch (type) {
    case 'px': return typeof v === 'number' ? pxs(v) : String(v)
    case 'deg': return typeof v === 'number' ? `${formatNumber(v)}°` : String(v)
    case 'percent': return typeof v === 'number' ? `${formatNumber(v * 100)}%` : String(v)
    case 'number': return typeof v === 'number' ? formatNumber(v) : String(v)
    case 'color': return isRGBA(v) ? formatColor({ ...v, a: v.a ?? 1 }, format) : String(v)
    case 'paint': return paintText(v, format)
    case 'effect': return effectText(v, format)
    case 'bool': return v ? 'Ya' : 'Tidak'
    case 'enum': return ENUM_LABEL[String(v)] ?? String(v)
    case 'text': return typeof v === 'string' ? `“${truncate(v)}”` : truncate(JSON.stringify(v))
    case 'padding':
    case 'radius': return boxText(v)
    case 'list': return Array.isArray(v) ? truncate(v.map((x) => (typeof x === 'number' ? formatNumber(x) : String(x))).join(', ')) : String(v)
    case 'shape': {
      const n = (v as { vertices?: unknown[] }).vertices?.length
      return n != null ? `Path (${n} titik)` : 'Path'
    }
    case 'lineHeight': {
      const lh = v as { unit?: string; value?: number }
      if (lh.unit === 'auto') return 'Auto'
      return lh.unit === 'percent' ? `${formatNumber(lh.value ?? 0)}%` : pxs(lh.value ?? 0)
    }
    case 'letterSpacing': {
      const ls = v as { unit?: string; value?: number }
      return ls.unit === 'percent' ? `${formatNumber(ls.value ?? 0)}%` : pxs(ls.value ?? 0)
    }
    default: return truncate(String(v))
  }
}

/** Colour for a swatch next to the value, when the value is (or holds) a solid colour. */
export function changeSwatch(type: ValueType, v: unknown): RGBA | null {
  if (type === 'color' && isRGBA(v)) return { ...v, a: v.a ?? 1 }
  if (type === 'paint' && v && typeof v === 'object') {
    const p = v as { type?: string; color?: unknown; opacity?: number }
    if (p.type === 'solid' && isRGBA(p.color)) return { ...p.color, a: (p.color.a ?? 1) * (p.opacity ?? 1) }
  }
  return null
}
