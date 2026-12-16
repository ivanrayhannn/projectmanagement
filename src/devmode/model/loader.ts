import { unzipSync, strFromU8 } from 'fflate'
import type { FigDocument, FigNode, LoadedFile, Matrix, NodeId, Rect, Variable } from './types'
import { IDENTITY, multiply, transformedBounds } from './geometry'

// ---------------------------------------------------------------------------
// Reading files
// ---------------------------------------------------------------------------

/** FNV-1a 32-bit hash, hex. Used to key local data per document content. */
export function hashBytes(bytes: Uint8Array): string {
  let h = 0x811c9dc5
  for (let i = 0; i < bytes.length; i++) {
    h ^= bytes[i]
    h = Math.imul(h, 0x01000193)
  }
  return (h >>> 0).toString(16).padStart(8, '0')
}

export function documentKey(fileName: string, docBytes: Uint8Array): string {
  const base = fileName.replace(/\.(figcraft|json)$/i, '')
  return `${base}#${hashBytes(docBytes)}`
}

export function validateDocument(doc: unknown): FigDocument {
  const d = doc as FigDocument
  if (!d || typeof d !== 'object' || !Array.isArray(d.pages) || typeof d.nodes !== 'object') {
    throw new Error('document.json tidak valid: butuh "pages" dan "nodes"')
  }
  d.styles ??= []
  d.comments ??= []
  d.variables ??= { collections: [], variables: [] }
  d.variables.collections ??= []
  d.variables.variables ??= []
  return d
}

/**
 * Parse a .figcraft archive (zip with document.json and thumbnail.png).
 * A bare document.json is accepted as well.
 */
export function parseFigcraft(bytes: Uint8Array, fileName = 'document.figcraft'): LoadedFile {
  const isZip = bytes[0] === 0x50 && bytes[1] === 0x4b
  let docBytes: Uint8Array
  let thumbnail: Uint8Array | undefined
  if (isZip) {
    const files = unzipSync(bytes)
    const docEntry = Object.keys(files).find((k) => k === 'document.json' || k.endsWith('/document.json'))
    if (!docEntry) throw new Error('Arsip .figcraft tidak berisi document.json')
    docBytes = files[docEntry]
    const thumbEntry = Object.keys(files).find((k) => k.endsWith('thumbnail.png'))
    thumbnail = thumbEntry ? files[thumbEntry] : undefined
  } else {
    docBytes = bytes
  }
  const document = validateDocument(JSON.parse(strFromU8(docBytes)))
  return { document, thumbnail, key: documentKey(fileName, docBytes), fileName }
}

export async function loadFigcraftFromUrl(url: string, fileName?: string): Promise<LoadedFile> {
  const res = await fetch(url)
  if (!res.ok) throw new Error(`Gagal memuat ${url}: ${res.status}`)
  const buf = new Uint8Array(await res.arrayBuffer())
  return parseFigcraft(buf, fileName ?? url.split('/').pop()?.split('?')[0] ?? 'document.figcraft')
}

export async function loadFigcraftFromFile(file: File): Promise<LoadedFile> {
  return parseFigcraft(new Uint8Array(await file.arrayBuffer()), file.name)
}

// ---------------------------------------------------------------------------
// Tree helpers (pure)
// ---------------------------------------------------------------------------

export function getNode(doc: FigDocument, id: NodeId | null | undefined): FigNode | undefined {
  return id == null ? undefined : doc.nodes[String(id)]
}

export function childrenOf(doc: FigDocument, id: NodeId): FigNode[] {
  const n = getNode(doc, id)
  return (n?.children ?? []).map((c) => getNode(doc, c)).filter((c): c is FigNode => !!c)
}

/** Ancestors from the direct parent up to (and including) the page. */
export function ancestorsOf(doc: FigDocument, id: NodeId): FigNode[] {
  const out: FigNode[] = []
  let cur = getNode(doc, id)
  const guard = new Set<NodeId>()
  while (cur && cur.parent != null && !guard.has(cur.parent)) {
    guard.add(cur.parent)
    const p = getNode(doc, cur.parent)
    if (!p) break
    out.push(p)
    cur = p
  }
  return out
}

export function pageOf(doc: FigDocument, id: NodeId): NodeId | undefined {
  const n = getNode(doc, id)
  if (!n) return undefined
  if (n.type === 'page') return n.id
  return ancestorsOf(doc, id).find((a) => a.type === 'page')?.id
}

export function isAncestor(doc: FigDocument, ancestor: NodeId, id: NodeId): boolean {
  return ancestorsOf(doc, id).some((a) => a.id === ancestor)
}

/** Depth-first walk of a subtree (node itself included). */
export function walk(doc: FigDocument, id: NodeId, visit: (n: FigNode, depth: number) => void | false, depth = 0): void {
  const n = getNode(doc, id)
  if (!n) return
  if (visit(n, depth) === false) return
  for (const c of n.children ?? []) walk(doc, c, visit, depth + 1)
}

// ---------------------------------------------------------------------------
// Geometry (pure)
// ---------------------------------------------------------------------------

export function localTransform(n: FigNode): Matrix {
  return (n.transform as Matrix | undefined) ?? IDENTITY
}

/** Node-to-page matrix. Transforms are stored relative to the parent; the page is the origin. */
export function absoluteTransform(doc: FigDocument, id: NodeId): Matrix {
  const n = getNode(doc, id)
  if (!n || n.type === 'page') return IDENTITY
  let m = localTransform(n)
  for (const a of ancestorsOf(doc, id)) {
    if (a.type === 'page') break
    m = multiply(localTransform(a), m)
  }
  return m
}

/** Axis-aligned bounding box of a node in page coordinates. */
export function absoluteBounds(doc: FigDocument, id: NodeId): Rect | null {
  const n = getNode(doc, id)
  if (!n || n.type === 'page') return null
  return transformedBounds(absoluteTransform(doc, id), n.width, n.height)
}

/** Absolute bounds for every node under a page, computed in one pass. */
export function computeAbsoluteBounds(doc: FigDocument, pageId: NodeId): Map<NodeId, Rect> {
  const out = new Map<NodeId, Rect>()
  const visit = (id: NodeId, parentM: Matrix) => {
    const n = getNode(doc, id)
    if (!n) return
    const m = n.type === 'page' ? IDENTITY : multiply(parentM, localTransform(n))
    if (n.type !== 'page') out.set(n.id, transformedBounds(m, n.width, n.height))
    for (const c of n.children ?? []) visit(c, m)
  }
  visit(pageId, IDENTITY)
  return out
}

// ---------------------------------------------------------------------------
// Variables / tokens (pure)
// ---------------------------------------------------------------------------

export function findVariable(doc: FigDocument, variableId: string): Variable | undefined {
  return doc.variables?.variables?.find((v) => v.id === variableId)
}

export interface ResolvedVariable {
  variable: Variable
  collectionName?: string
  modeId: string
  modeName?: string
  type: string
  value: unknown
}

/**
 * Resolve a variable to a concrete value. Uses the given mode, else the collection's first mode.
 * Follows aliases (`{type: 'alias', value: 'VariableID:x'}`) up to a fixed depth.
 */
export function resolveVariable(doc: FigDocument, variableId: string, modeId?: string, depth = 0): ResolvedVariable | undefined {
  const variable = findVariable(doc, variableId)
  if (!variable || depth > 16) return undefined
  const collection = doc.variables.collections.find((c) => c.id === variable.collection)
  const mode = modeId && variable.values[modeId] ? modeId : collection?.modes[0]?.id ?? Object.keys(variable.values)[0]
  const raw = variable.values[mode]
  if (!raw) return undefined
  const aliasTarget = raw.type === 'alias' || raw.type === 'VARIABLE_ALIAS'
    ? (typeof raw.value === 'string' ? raw.value : (raw.value as { id?: string })?.id)
    : undefined
  if (aliasTarget) return resolveVariable(doc, aliasTarget, modeId, depth + 1)
  return {
    variable,
    collectionName: collection?.name,
    modeId: mode,
    modeName: collection?.modes.find((m) => m.id === mode)?.name,
    type: raw.type,
    value: raw.value,
  }
}

/** Variables bound to a node's properties, resolved. */
export function resolveBoundVariables(doc: FigDocument, node: FigNode, modeId?: string): Record<string, ResolvedVariable> {
  const out: Record<string, ResolvedVariable> = {}
  for (const [prop, varId] of Object.entries(node.bound ?? {})) {
    const r = resolveVariable(doc, varId, modeId)
    if (r) out[prop] = r
  }
  return out
}
