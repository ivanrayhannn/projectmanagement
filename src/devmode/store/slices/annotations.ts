import {
  annotationTargetExists,
  cleanText,
  DEFAULT_CATEGORY,
  isCategory,
  newAnnotationId,
  parseStoredAnnotations,
  type Annotation,
} from '../../annotations/model'
import { getNode, pageOf } from '../../model/loader'
import { readJSON, storageKeys, writeJSON, type KVStorage } from '../storage'
import type { AnnotationsSlice, Slice } from '../types'

export function readAnnotations(storage: KVStorage, docKey: string): Annotation[] {
  return parseStoredAnnotations(readJSON(storage, storageKeys.annotations(docKey)))
}

/** Default author label: who wrote the note, by the mode it was written in. */
const authorFor = (devMode: boolean) => (devMode ? 'Developer' : 'Desainer')

export const createAnnotationsSlice: Slice<AnnotationsSlice> = ({ set, get, storage }) => {
  const persist = (list: Annotation[]) => {
    const key = get().file?.key
    if (!key) return
    if (!list.length) storage.removeItem(storageKeys.annotations(key))
    else writeJSON(storage, storageKeys.annotations(key), { version: 1, items: list })
  }
  const commit = (list: Annotation[]) => {
    set({ annotations: list })
    persist(list)
  }
  const find = (id: string) => get().annotations.find((a) => a.id === id)
  const replace = (next: Annotation) => commit(get().annotations.map((a) => (a.id === next.id ? next : a)))
  const now = () => new Date().toISOString()

  return {
    annotations: [],
    showAnnotations: readJSON<boolean>(storage, storageKeys.showAnnotations) !== false,
    annotationPopover: null,
    annotationHoverId: null,
    annotationFocusId: null,
    annotationFilter: 'all',

    addAnnotation(nodeId, text, opts = {}) {
      // Notes are not design edits: allowed in design mode and in Dev Mode.
      const s = get()
      const t = cleanText(text)
      const n = s.document ? getNode(s.document, nodeId) : undefined
      if (!t || !n || n.type === 'page' || !s.file) return null
      const ts = now()
      const a: Annotation = { id: newAnnotationId(), nodeId, text: t, createdAt: ts, updatedAt: ts, category: isCategory(opts.category) ? opts.category : DEFAULT_CATEGORY }
      const author = opts.author?.trim() || authorFor(s.devMode)
      if (author) a.author = author.slice(0, 80)
      if (opts.offset) a.offset = { x: opts.offset.x, y: opts.offset.y }
      commit([...s.annotations, a])
      return a
    },

    updateAnnotation(id, patch) {
      const a = find(id)
      if (!a) return false
      const next: Annotation = { ...a }
      if (patch.text !== undefined) {
        const t = cleanText(patch.text)
        if (!t) return false
        next.text = t
      }
      if (patch.category !== undefined && isCategory(patch.category)) next.category = patch.category
      if (patch.offset !== undefined) {
        if (patch.offset) next.offset = { x: patch.offset.x, y: patch.offset.y }
        else delete next.offset
      }
      if (next.text === a.text && next.category === a.category && next.offset?.x === a.offset?.x && next.offset?.y === a.offset?.y) return false
      next.updatedAt = now()
      replace(next)
      return true
    },

    removeAnnotation(id) {
      const s = get()
      if (!find(id)) return false
      commit(s.annotations.filter((a) => a.id !== id))
      const popId = s.annotationPopover && 'id' in s.annotationPopover ? s.annotationPopover.id : null
      set({
        annotationPopover: popId === id ? null : s.annotationPopover,
        annotationHoverId: s.annotationHoverId === id ? null : s.annotationHoverId,
        annotationFocusId: s.annotationFocusId === id ? null : s.annotationFocusId,
      })
      return true
    },

    toggleAnnotationResolved(id) {
      const a = find(id)
      if (!a) return false
      const next: Annotation = { ...a, updatedAt: now() }
      if (a.resolved) delete next.resolved
      else next.resolved = true
      replace(next)
      return true
    },

    setShowAnnotations(on) {
      set(on ? { showAnnotations: true } : { showAnnotations: false, annotationPopover: null, annotationHoverId: null })
      writeJSON(storage, storageKeys.showAnnotations, on)
    },

    startAnnotationDraft(nodeId) {
      const s = get()
      const id = nodeId ?? (s.selection.length === 1 ? s.selection[0] : null)
      const doc = s.document
      if (id == null || !doc) return false
      const n = getNode(doc, id)
      if (!n || n.type === 'page' || pageOf(doc, id) !== s.currentPageId) return false
      if (!s.selection.includes(id)) s.select(id)
      set({ annotationPopover: { kind: 'new', nodeId: id }, showAnnotations: true })
      return true
    },

    openAnnotation(id, mode = 'view') {
      const s = get()
      const a = find(id)
      if (!a || !annotationTargetExists(s.document, a)) return false
      if (!(s.selection.length === 1 && s.selection[0] === a.nodeId)) s.select(a.nodeId)
      set({ annotationPopover: { kind: mode, id }, annotationFocusId: id, showAnnotations: true })
      return true
    },

    closeAnnotationPopover() {
      if (get().annotationPopover) set({ annotationPopover: null })
    },

    setAnnotationHover(id) {
      set({ annotationHoverId: id })
    },

    revealAnnotation(id) {
      const s = get()
      const a = find(id)
      if (!a || !annotationTargetExists(s.document, a)) {
        set({ annotationFocusId: a ? id : null })
        return false
      }
      if (!s.revealNode(a.nodeId)) return false
      set({ annotationFocusId: id, annotationPopover: null, showAnnotations: true })
      return true
    },

    setAnnotationFilter(f) {
      set({ annotationFilter: f })
    },
  }
}
