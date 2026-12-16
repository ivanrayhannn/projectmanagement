// Memoised frame diffs and the change detector behind the "Ada perubahan" badge.

import { getNode } from '../model/loader'
import type { FigDocument, FigNode, NodeId } from '../model/types'
import type { DevModeState } from '../store/types'
import { diffFrame, type FrameDiff } from './diff'
import type { HandoffEntry, HandoffSnapshot } from './model'
import { setChangeDetector } from './selectors'

interface CacheEntry { root: FigNode | undefined; doc: FigDocument; diff: FrameDiff }

// Keyed by snapshot object: a (re)mark creates a new snapshot, so the version is part of the key.
const cache = new WeakMap<HandoffSnapshot, CacheEntry>()

/**
 * Diff of a marked frame against the document. applyEdits keeps object identity for untouched
 * subtrees, so an unchanged root object means an unchanged frame: edits elsewhere in the
 * document reuse the cached result instead of walking the frame again.
 */
export function getFrameDiff(entry: HandoffEntry, doc: FigDocument): FrameDiff {
  const root = getNode(doc, entry.frameId)
  const hit = cache.get(entry.snapshot)
  if (hit && (hit.doc === doc || (root !== undefined && hit.root === root))) return hit.diff
  const diff = diffFrame(entry.snapshot, doc)
  cache.set(entry.snapshot, { root, doc, diff })
  return diff
}

/** Diff for the frame shown in Compare, or null. Stable between renders (memoised). */
export function getCompareDiff(state: Pick<DevModeState, 'compareFrameId' | 'handoff' | 'document'>): FrameDiff | null {
  const id = state.compareFrameId
  if (id == null || !state.document) return null
  const entry = state.handoff[String(id)]
  return entry ? getFrameDiff(entry, state.document) : null
}

/** The marked top-level frame that contains `id` (or is `id`). */
export function handoffFrameOf(state: Pick<DevModeState, 'handoff' | 'document'>, id: NodeId | null | undefined): NodeId | null {
  const doc = state.document
  if (!doc || id == null) return null
  let cur = getNode(doc, id)
  while (cur && cur.type !== 'page') {
    if (state.handoff[String(cur.id)]) return cur.id
    cur = getNode(doc, cur.parent)
  }
  return null
}

export function installChangeDetector(): void {
  setChangeDetector((entry, doc) => (getFrameDiff(entry, doc).changed ? 'changed' : 'unchanged'))
}
