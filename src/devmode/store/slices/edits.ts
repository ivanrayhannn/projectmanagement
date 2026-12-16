import { applyEdits, EMPTY_EDITS, isEmptyEdits, withDeleted, withNodePatch, type DesignEdits } from '../../model/edits'
import { getNode } from '../../model/loader'
import { storageKeys, writeJSON } from '../storage'
import type { EditsSlice, Slice } from '../types'

const MAX_HISTORY = 200

export const createEditsSlice: Slice<EditsSlice> = ({ set, get, storage }) => {
  const persist = (edits: DesignEdits) => {
    const key = get().file?.key
    if (!key) return
    if (isEmptyEdits(edits)) storage.removeItem(storageKeys.edits(key))
    else writeJSON(storage, storageKeys.edits(key), edits)
  }

  /** Replace current edits; push the previous ones on the undo stack unless a gesture owns the entry. */
  const commit = (next: DesignEdits, opts: { record: boolean }) => {
    const s = get()
    const base = s.baseDocument
    if (!base) return
    const patch: Partial<ReturnType<typeof get>> = { edits: next, document: applyEdits(base, next) }
    if (opts.record) {
      patch.undoStack = [...s.undoStack, s.edits].slice(-MAX_HISTORY)
      patch.redoStack = []
    }
    set(patch)
    if (!s.gestureActive) persist(next)
  }

  return {
    edits: EMPTY_EDITS,
    undoStack: [],
    redoStack: [],
    gestureActive: false,

    canEdit() {
      const s = get()
      return !s.devMode && !!s.baseDocument
    },

    updateNode(id, patch) {
      const s = get()
      if (!s.canEdit()) return false
      const node = getNode(s.document!, id)
      if (!node || node.type === 'page') return false
      commit(withNodePatch(s.edits, id, patch), { record: !s.gestureActive })
      return true
    },

    deleteNodes(ids) {
      const s = get()
      if (!s.canEdit()) return false
      const valid = ids.filter((id) => {
        const n = getNode(s.document!, id)
        return n && n.type !== 'page'
      })
      if (!valid.length) return false
      commit(withDeleted(s.edits, valid), { record: true })
      set({
        selection: get().selection.filter((id) => !valid.includes(id) && getNode(get().document!, id)),
        hoverId: null,
        editingTextId: null,
      })
      return true
    },

    beginGesture() {
      const s = get()
      if (!s.canEdit() || s.gestureActive) return false
      set({ gestureActive: true, undoStack: [...s.undoStack, s.edits].slice(-MAX_HISTORY), redoStack: [] })
      return true
    },

    endGesture() {
      const s = get()
      if (!s.gestureActive) return
      set({ gestureActive: false })
      const last = s.undoStack[s.undoStack.length - 1]
      // A gesture that changed nothing should not leave an undo entry behind.
      if (last === s.edits) set({ undoStack: s.undoStack.slice(0, -1) })
      persist(s.edits)
    },

    undo() {
      const s = get()
      if (!s.canEdit() || s.gestureActive || !s.undoStack.length) return false
      const prev = s.undoStack[s.undoStack.length - 1]
      set({
        edits: prev,
        document: applyEdits(s.baseDocument!, prev),
        undoStack: s.undoStack.slice(0, -1),
        redoStack: [...s.redoStack, s.edits],
        editingTextId: null,
      })
      persist(prev)
      return true
    },

    redo() {
      const s = get()
      if (!s.canEdit() || s.gestureActive || !s.redoStack.length) return false
      const next = s.redoStack[s.redoStack.length - 1]
      set({
        edits: next,
        document: applyEdits(s.baseDocument!, next),
        redoStack: s.redoStack.slice(0, -1),
        undoStack: [...s.undoStack, s.edits],
      })
      persist(next)
      return true
    },

    resetEdits() {
      const s = get()
      if (!s.canEdit() || isEmptyEdits(s.edits)) return false
      commit(EMPTY_EDITS, { record: true })
      return true
    },
  }
}
