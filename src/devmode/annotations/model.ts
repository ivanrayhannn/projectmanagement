import { absoluteBounds, getNode, pageOf } from '../model/loader'
import type { FigDocument, NodeId } from '../model/types'

// Annotations are notes pinned to elements. They belong to Dev Mode, not to the design:
// stored per document next to (never inside) document.json, editable in both modes.

export type AnnotationCategory = 'umum' | 'interaksi' | 'aksesibilitas' | 'spesifikasi'

export interface Annotation {
  id: string
  nodeId: NodeId
  text: string
  author?: string
  createdAt: string
  updatedAt: string
  resolved?: boolean
  /** Pin position in page units relative to the node's top-left corner. Default: top-right corner. */
  offset?: { x: number; y: number }
  category?: AnnotationCategory
}

export const CATEGORIES: { id: AnnotationCategory; label: string; color: string }[] = [
  { id: 'umum', label: 'Umum', color: '#8b5cf6' },
  { id: 'interaksi', label: 'Interaksi', color: '#0d99ff' },
  { id: 'aksesibilitas', label: 'Aksesibilitas', color: '#f97316' },
  { id: 'spesifikasi', label: 'Spesifikasi', color: '#14b8a6' },
]

export const DEFAULT_CATEGORY: AnnotationCategory = 'umum'
export const MAX_TEXT = 4000

export function categoryOf(a: Pick<Annotation, 'category'>) {
  return CATEGORIES.find((c) => c.id === a.category) ?? CATEGORIES[0]
}

export function isCategory(v: unknown): v is AnnotationCategory {
  return CATEGORIES.some((c) => c.id === v)
}

export function cleanText(text: string): string {
  return text.trim().slice(0, MAX_TEXT)
}

export function newAnnotationId(): string {
  return `a${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`
}

const isFiniteNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)

/** Tolerant parse of the stored list; drops malformed entries instead of failing. */
export function parseStoredAnnotations(raw: unknown): Annotation[] {
  const items = (raw as { version?: number; items?: unknown })?.items
  if (!Array.isArray(items)) return []
  const out: Annotation[] = []
  const seen = new Set<string>()
  for (const it of items) {
    const a = it as Partial<Annotation>
    if (!a || typeof a.id !== 'string' || seen.has(a.id) || !isFiniteNum(a.nodeId) || typeof a.text !== 'string' || typeof a.createdAt !== 'string') continue
    seen.add(a.id)
    const ann: Annotation = {
      id: a.id,
      nodeId: a.nodeId,
      text: a.text,
      createdAt: a.createdAt,
      updatedAt: typeof a.updatedAt === 'string' ? a.updatedAt : a.createdAt,
    }
    if (typeof a.author === 'string' && a.author) ann.author = a.author
    if (a.resolved === true) ann.resolved = true
    if (a.offset && isFiniteNum(a.offset.x) && isFiniteNum(a.offset.y)) ann.offset = { x: a.offset.x, y: a.offset.y }
    if (isCategory(a.category)) ann.category = a.category
    out.push(ann)
  }
  return out
}

/**
 * Pin numbers: one global sequence per document, ordered by createdAt (insertion order breaks
 * ties). Editing or resolving never changes a number; deleting closes the gap.
 */
export function annotationNumbers(list: Annotation[]): Map<string, number> {
  const sorted = list.map((a, i) => ({ a, i })).sort((x, y) => (x.a.createdAt < y.a.createdAt ? -1 : x.a.createdAt > y.a.createdAt ? 1 : x.i - y.i))
  return new Map(sorted.map((x, n) => [x.a.id, n + 1]))
}

/** Annotations in pin-number order. */
export function sortAnnotations(list: Annotation[]): Annotation[] {
  const nums = annotationNumbers(list)
  return [...list].sort((a, b) => nums.get(a.id)! - nums.get(b.id)!)
}

/** False when the element was deleted (by an edit) or never existed in this document. */
export function annotationTargetExists(doc: FigDocument | null, a: Annotation): boolean {
  return !!doc && !!getNode(doc, a.nodeId) && pageOf(doc, a.nodeId) != null
}

/** Pin anchor in page coordinates, or null when the element is gone. */
export function pinAnchor(doc: FigDocument, a: Annotation): { x: number; y: number } | null {
  const r = absoluteBounds(doc, a.nodeId)
  if (!r) return null
  const o = a.offset ?? { x: r.width, y: 0 }
  return { x: r.x + o.x, y: r.y + o.y }
}

export type AnnotationFilter = 'all' | 'selected' | 'open'

export function filterAnnotations(list: Annotation[], filter: AnnotationFilter, selection: NodeId[]): Annotation[] {
  if (filter === 'open') return list.filter((a) => !a.resolved)
  if (filter === 'selected') return list.filter((a) => selection.includes(a.nodeId))
  return list
}
