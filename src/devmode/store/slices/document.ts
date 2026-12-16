import { applyEdits, EMPTY_EDITS, type DesignEdits } from '../../model/edits'
import { getNode } from '../../model/loader'
import { readJSON, storageKeys } from '../storage'
import type { DocumentSlice, Slice } from '../types'
import { readAnnotations } from './annotations'
import { readHandoff } from './handoff'

export const createDocumentSlice: Slice<DocumentSlice> = ({ set, get, storage }) => ({
  file: null,
  baseDocument: null,
  document: null,
  currentPageId: null,
  loadError: null,

  loadFile(file) {
    const base = file.document
    const stored = readJSON<DesignEdits>(storage, storageKeys.edits(file.key))
    const edits = stored && stored.version === 1 && stored.nodes && Array.isArray(stored.deleted) ? stored : EMPTY_EDITS
    const cp = base.current_page
    const currentPageId = cp != null && base.pages.includes(cp) ? cp : base.pages[0] ?? null
    set({
      file,
      baseDocument: base,
      edits,
      document: applyEdits(base, edits),
      currentPageId,
      selection: [],
      hoverId: null,
      editingTextId: null,
      undoStack: [],
      redoStack: [],
      gestureActive: false,
      loadError: null,
      handoff: readHandoff(storage, file.key, base),
      compareFrameId: null,
      compareFocusId: null,
      revealRequest: null,
      annotations: readAnnotations(storage, file.key),
      annotationPopover: null,
      annotationHoverId: null,
      annotationFocusId: null,
    })
  },

  setLoadError(msg) {
    set({ loadError: msg })
  },

  setPage(id) {
    const doc = get().document
    if (!doc || getNode(doc, id)?.type !== 'page') return
    set({ currentPageId: id, selection: [], hoverId: null, editingTextId: null, annotationPopover: null, annotationHoverId: null })
  },
})
