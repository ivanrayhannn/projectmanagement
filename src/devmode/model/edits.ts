import type { FigDocument, FigNode, NodeId } from './types'

/**
 * Design edits made in this viewer. They are kept apart from the original document and
 * applied on top of it as an overlay, so the loaded file is never mutated.
 */
export interface DesignEdits {
  version: 1
  /** Shallow property patches per node id (each key replaces the original value). */
  nodes: Record<string, Partial<FigNode>>
  /** Deleted node ids (their subtrees disappear too). */
  deleted: NodeId[]
}

export const EMPTY_EDITS: DesignEdits = Object.freeze({ version: 1, nodes: {}, deleted: [] }) as DesignEdits

export function isEmptyEdits(e: DesignEdits): boolean {
  return Object.keys(e.nodes).length === 0 && e.deleted.length === 0
}

/** Merge a patch for one node into an edits object (returns a new object). */
export function withNodePatch(edits: DesignEdits, id: NodeId, patch: Partial<FigNode>): DesignEdits {
  const key = String(id)
  return { ...edits, nodes: { ...edits.nodes, [key]: { ...edits.nodes[key], ...patch } } }
}

export function withDeleted(edits: DesignEdits, ids: NodeId[]): DesignEdits {
  const set = new Set(edits.deleted)
  ids.forEach((id) => set.add(id))
  return { ...edits, deleted: [...set] }
}

/**
 * Produce the effective document: original + edits. Structural sharing: untouched nodes keep
 * their object identity, while patched nodes and all their ancestors get new objects. This
 * means "same node object" implies "same subtree", which the renderer uses for memoisation.
 */
export function applyEdits(doc: FigDocument, edits: DesignEdits): FigDocument {
  if (isEmptyEdits(edits)) return doc
  const nodes: Record<string, FigNode> = { ...doc.nodes }
  const touched = new Set<string>()

  const touchAncestors = (id: NodeId | undefined) => {
    let cur = id
    while (cur != null) {
      const key = String(cur)
      const n = nodes[key]
      if (!n) break
      if (!touched.has(key)) {
        nodes[key] = { ...n }
        touched.add(key)
      }
      cur = n.parent
    }
  }

  for (const [key, patch] of Object.entries(edits.nodes)) {
    const n = nodes[key]
    if (!n) continue
    nodes[key] = { ...n, ...patch, id: n.id, type: n.type, parent: n.parent, children: n.children }
    touched.add(key)
    touchAncestors(n.parent)
  }

  for (const id of edits.deleted) {
    const n = nodes[String(id)]
    if (!n || n.type === 'page') continue
    const stack = [id]
    while (stack.length) {
      const cur = stack.pop()!
      const cn = nodes[String(cur)]
      if (!cn) continue
      stack.push(...(cn.children ?? []))
      delete nodes[String(cur)]
    }
    if (n.parent != null && nodes[String(n.parent)]) {
      touchAncestors(n.parent)
      const p = nodes[String(n.parent)]
      p.children = (p.children ?? []).filter((c) => c !== id)
    }
  }

  return { ...doc, nodes }
}
