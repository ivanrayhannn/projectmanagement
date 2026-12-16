import { getNode } from '../model/loader'
import type { FigDocument, NodeId } from '../model/types'
import type { DevModeState } from '../store/types'
import type { HandoffEntry, HandoffMap } from './model'

export interface ReadyFrame {
  frameId: NodeId
  pageId: NodeId
  /** Current name in the document (the snapshot keeps the name at marking time). */
  name: string
  entry: HandoffEntry
}

export interface ReadyPageGroup {
  pageId: NodeId
  pageName: string
  frames: ReadyFrame[]
}

let lastIn: [HandoffMap, FigDocument | null] | null = null
let lastOut: ReadyFrame[] = []

/**
 * Marked frames (ready or completed) that still exist as top-level frames, in document order
 * (page order, then layer order). Memoised on (handoff, document) so it is safe in useStore.
 */
export function getReadyFrames(state: Pick<DevModeState, 'handoff' | 'document'>): ReadyFrame[] {
  const { handoff, document: doc } = state
  if (lastIn && lastIn[0] === handoff && lastIn[1] === doc) return lastOut
  const out: ReadyFrame[] = []
  if (doc) {
    for (const pid of doc.pages) {
      for (const cid of getNode(doc, pid)?.children ?? []) {
        const entry = handoff[String(cid)]
        if (entry) out.push({ frameId: cid, pageId: pid, name: getNode(doc, cid)?.name ?? entry.snapshot.nodes[String(cid)]?.name ?? '', entry })
      }
    }
  }
  lastIn = [handoff, doc]
  lastOut = out
  return out
}

export function groupByPage(doc: FigDocument, frames: ReadyFrame[]): ReadyPageGroup[] {
  const groups = new Map<NodeId, ReadyPageGroup>()
  for (const f of frames) {
    let g = groups.get(f.pageId)
    if (!g) groups.set(f.pageId, (g = { pageId: f.pageId, pageName: getNode(doc, f.pageId)?.name ?? `Page ${f.pageId}`, frames: [] }))
    g.frames.push(f)
  }
  return [...groups.values()]
}

export function getHandoffEntry(state: Pick<DevModeState, 'handoff'>, id: NodeId | null | undefined): HandoffEntry | undefined {
  return id == null ? undefined : state.handoff[String(id)]
}

/**
 * Placeholder for T-7 (compare changes): whether the live frame differs from its snapshot.
 * Returns 'unknown' until the compare engine is plugged in with setChangeDetector().
 */
export type FrameChangeState = 'unknown' | 'unchanged' | 'changed'
export type ChangeDetector = (entry: HandoffEntry, doc: FigDocument) => FrameChangeState

let detector: ChangeDetector | null = null
export function setChangeDetector(fn: ChangeDetector | null): void {
  detector = fn
}

export function getFrameChangeState(state: Pick<DevModeState, 'handoff' | 'document'>, id: NodeId): FrameChangeState {
  const entry = state.handoff[String(id)]
  if (!entry || !state.document || !detector) return 'unknown'
  return detector(entry, state.document)
}
