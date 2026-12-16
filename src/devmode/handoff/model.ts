// Dev handoff ("Ready for dev") data. Owned by Dev Mode and stored next to the document
// (localStorage per document), never inside document.json.

import { getNode } from '../model/loader'
import type { FigDocument, FigNode, NodeId } from '../model/types'

export type HandoffStatus = 'ready' | 'completed'

/**
 * Frozen copy of a frame subtree at the moment it was marked. `nodes` uses the same shape as
 * FigDocument.nodes (string id -> node) and holds the root and every descendant, deep cloned
 * from the effective document (base + design edits). T-7 diffs it against the live frame.
 */
export interface HandoffSnapshot {
  rootId: NodeId
  /** Page that held the frame when the snapshot was taken. */
  pageId: NodeId | null
  takenAt: string // ISO 8601
  nodes: Record<string, FigNode>
}

export interface HandoffEntry {
  frameId: NodeId
  status: HandoffStatus
  /** When the frame was (last) marked Ready for dev. ISO 8601. */
  markedAt: string
  /** Set when a developer or designer marked the work completed. ISO 8601. */
  completedAt?: string
  /** Increments on every (re)mark, so later stages can say "version 3". */
  version: number
  note?: string
  snapshot: HandoffSnapshot
}

export type HandoffMap = Record<string, HandoffEntry>

export interface StoredHandoff {
  version: 1
  entries: HandoffMap
}

/** Node types that can be handed off when they sit directly on a page. */
export const HANDOFF_TYPES: ReadonlySet<string> = new Set(['frame', 'section', 'component', 'componentSet'])

/** Only top-level containers (direct children of a page) can be marked Ready for dev. */
export function isHandoffCandidate(doc: FigDocument, id: NodeId): boolean {
  const n = getNode(doc, id)
  if (!n || !HANDOFF_TYPES.has(n.type)) return false
  return getNode(doc, n.parent)?.type === 'page'
}

const clone = <T,>(v: T): T => (typeof structuredClone === 'function' ? structuredClone(v) : JSON.parse(JSON.stringify(v)))

/** Pure: deep copy of the frame and all its descendants. Returns null for unknown ids. */
export function takeSnapshot(frameId: NodeId, doc: FigDocument, now: Date = new Date()): HandoffSnapshot | null {
  const root = getNode(doc, frameId)
  if (!root) return null
  const nodes: Record<string, FigNode> = {}
  const stack: NodeId[] = [frameId]
  while (stack.length) {
    const id = stack.pop()!
    const key = String(id)
    if (nodes[key]) continue
    const n = getNode(doc, id)
    if (!n) continue
    nodes[key] = clone(n)
    for (const c of n.children ?? []) stack.push(c)
  }
  const parent = getNode(doc, root.parent)
  return { rootId: frameId, pageId: parent?.type === 'page' ? parent.id : null, takenAt: now.toISOString(), nodes }
}

/** Validates what came out of storage; drops malformed entries. */
export function parseStoredHandoff(raw: unknown): HandoffMap {
  const s = raw as StoredHandoff | undefined
  if (!s || s.version !== 1 || !s.entries || typeof s.entries !== 'object') return {}
  const out: HandoffMap = {}
  for (const [k, e] of Object.entries(s.entries)) {
    if (!e || typeof e.frameId !== 'number' || String(e.frameId) !== k) continue
    if (e.status !== 'ready' && e.status !== 'completed') continue
    if (!e.snapshot || typeof e.snapshot.rootId !== 'number' || !e.snapshot.nodes) continue
    out[k] = e
  }
  return out
}

/**
 * Status that a node may already carry from FigCraft itself (read-only import). The sample
 * file has none; these field names are the ones a future FigCraft export would plausibly use.
 */
export function builtinDevStatus(n: FigNode): HandoffStatus | null {
  const v = (n.devStatus ?? n.dev_status ?? (n.dev as { status?: unknown } | undefined)?.status) as unknown
  const s = typeof v === 'string' ? v.toLowerCase().replace(/[\s_-]/g, '') : typeof v === 'object' && v ? String((v as { type?: unknown }).type ?? '').toLowerCase() : ''
  if (s === 'readyfordev' || s === 'ready') return 'ready'
  if (s === 'completed' || s === 'done') return 'completed'
  return null
}

/** Entries implied by built-in node status, for frames that have no local entry yet. */
export function importBuiltinStatus(doc: FigDocument, existing: HandoffMap, now: Date = new Date()): HandoffMap {
  let out = existing
  for (const pid of doc.pages) {
    for (const cid of getNode(doc, pid)?.children ?? []) {
      if (out[String(cid)] || !isHandoffCandidate(doc, cid)) continue
      const status = builtinDevStatus(getNode(doc, cid)!)
      if (!status) continue
      const snapshot = takeSnapshot(cid, doc, now)!
      if (out === existing) out = { ...existing }
      out[String(cid)] = { frameId: cid, status, markedAt: snapshot.takenAt, version: 1, snapshot }
    }
  }
  return out
}
