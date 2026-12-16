import { importBuiltinStatus, isHandoffCandidate, parseStoredHandoff, takeSnapshot, type HandoffEntry, type HandoffMap } from '../../handoff/model'
import { absoluteBounds, getNode, pageOf } from '../../model/loader'
import type { FigDocument, NodeId } from '../../model/types'
import { readJSON, storageKeys, writeJSON, type KVStorage } from '../storage'
import type { HandoffSlice, Slice } from '../types'

/** Handoff entries for a document: what is stored locally plus read-only built-in status. */
export function readHandoff(storage: KVStorage, docKey: string, base: FigDocument): HandoffMap {
  return importBuiltinStatus(base, parseStoredHandoff(readJSON(storage, storageKeys.handoff(docKey))))
}

const cleanNote = (note: string | undefined) => {
  const t = note?.trim()
  return t ? t.slice(0, 2000) : undefined
}

export const createHandoffSlice: Slice<HandoffSlice> = ({ set, get, storage }) => {
  const persist = (map: HandoffMap) => {
    const key = get().file?.key
    if (!key) return
    if (!Object.keys(map).length) storage.removeItem(storageKeys.handoff(key))
    else writeJSON(storage, storageKeys.handoff(key), { version: 1, entries: map })
  }
  const commit = (map: HandoffMap) => {
    set({ handoff: map })
    persist(map)
  }
  /** Marking and unmarking are design-mode actions (same rule as editing). */
  const canMark = (id: NodeId) => {
    const s = get()
    return s.canEdit() && !!s.document && isHandoffCandidate(s.document, id)
  }

  return {
    handoff: {},
    handoffShowAllLayers: readJSON<boolean>(storage, storageKeys.handoffShowAll) === true,
    revealRequest: null,
    compareFrameId: null,
    compareFocusId: null,

    canMarkReady(id) {
      return canMark(id)
    },

    markReadyForDev(id, note) {
      const s = get()
      if (!canMark(id)) return false
      const prev = s.handoff[String(id)]
      const snapshot = takeSnapshot(id, s.document!)!
      const entry: HandoffEntry = {
        frameId: id,
        status: 'ready',
        markedAt: snapshot.takenAt,
        version: (prev?.version ?? 0) + 1,
        snapshot,
      }
      const n = note === undefined ? prev?.note : cleanNote(note)
      if (n) entry.note = n
      commit({ ...s.handoff, [String(id)]: entry })
      return true
    },

    remarkReady(id, note) {
      if (!get().handoff[String(id)]) return false
      return get().markReadyForDev(id, note)
    },

    unmarkReadyForDev(id) {
      const s = get()
      if (!s.canEdit() || !s.handoff[String(id)]) return false
      const next = { ...s.handoff }
      delete next[String(id)]
      commit(next)
      if (s.compareFrameId === id) set({ compareFrameId: null, compareFocusId: null })
      return true
    },

    setHandoffNote(id, note) {
      const s = get()
      const e = s.handoff[String(id)]
      if (!s.canEdit() || !e) return false
      const n = cleanNote(note)
      if (n === e.note) return false
      const next: HandoffEntry = { ...e }
      if (n) next.note = n
      else delete next.note
      commit({ ...s.handoff, [String(id)]: next })
      return true
    },

    markCompleted(id) {
      // Allowed in both modes: a developer reports the frame as built. Snapshot is kept.
      const s = get()
      const e = s.handoff[String(id)]
      if (!e || e.status === 'completed') return false
      commit({ ...s.handoff, [String(id)]: { ...e, status: 'completed', completedAt: new Date().toISOString() } })
      return true
    },

    setHandoffShowAllLayers(on) {
      set({ handoffShowAllLayers: on })
      writeJSON(storage, storageKeys.handoffShowAll, on)
    },

    revealNode(id) {
      const s = get()
      const doc = s.document
      if (!doc || !getNode(doc, id)) return false
      const page = pageOf(doc, id)
      if (page == null) return false
      if (page !== s.currentPageId) {
        // The canvas fits a newly shown page; it reads revealRequest and zooms to it instead.
        s.setPage(page)
        set({ selection: [id], revealRequest: id })
        return true
      }
      s.select(id)
      const r = absoluteBounds(doc, id)
      if (r) s.zoomToRect(r)
      return true
    },

    openCompare(frameId) {
      const s = get()
      if (!s.handoff[String(frameId)] || !s.document || !getNode(s.document, frameId)) return false
      set({ compareFrameId: frameId, compareFocusId: null })
      get().revealNode(frameId)
      return true
    },

    closeCompare() {
      if (get().compareFrameId != null || get().compareFocusId != null) set({ compareFrameId: null, compareFocusId: null })
    },

    setCompareFocus(id) {
      set({ compareFocusId: id })
    },

    consumeRevealRequest() {
      const id = get().revealRequest
      if (id == null) return false
      set({ revealRequest: null })
      const doc = get().document
      const r = doc ? absoluteBounds(doc, id) : null
      if (!r) return false
      get().zoomToRect(r)
      return true
    },
  }
}
