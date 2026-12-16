import { afterEach, describe, expect, it, vi } from 'vitest'
import { getFrameDiff, installChangeDetector } from '../handoff/compare'
import { getFrameChangeState, setChangeDetector } from '../handoff/selectors'
import type { FigDocument, LoadedFile } from '../model/types'
import { createDevModeStore } from '../store'
import { memoryStorage, storageKeys } from '../store/storage'
import { annotationNumbers, annotationTargetExists, filterAnnotations, parseStoredAnnotations, pinAnchor, sortAnnotations } from './model'

function doc(): FigDocument {
  return {
    format: 'figcraft', version: 1, name: 'doc', pages: [1, 10], styles: [], comments: [], variables: { collections: [], variables: [] },
    nodes: {
      '1': { id: 1, name: 'Page 1', type: 'page', children: [2], width: 0, height: 0 },
      '2': { id: 2, name: 'Frame', type: 'frame', parent: 1, children: [3], width: 400, height: 300, transform: [1, 0, 0, 1, 100, 50] },
      '3': { id: 3, name: 'Label', type: 'text', parent: 2, width: 40, height: 17, characters: 'Hi', transform: [1, 0, 0, 1, 10, 20] },
      '10': { id: 10, name: 'Page 2', type: 'page', children: [11], width: 0, height: 0 },
      '11': { id: 11, name: 'Other', type: 'frame', parent: 10, children: [], width: 50, height: 50 },
    },
  }
}
const file = (): LoadedFile => ({ document: doc(), key: 'doc#1', fileName: 'doc.figcraft' })

function setup(storage = memoryStorage()) {
  const s = createDevModeStore({ storage })
  s.getState().loadFile(file())
  return { s, storage }
}

afterEach(() => vi.useRealTimers())

describe('annotations slice', () => {
  it('adds, updates, resolves and removes in both modes', () => {
    const { s } = setup()
    const a = s.getState().addAnnotation(3, '  Tombol harus 44px  ', { category: 'aksesibilitas' })!
    expect(a.text).toBe('Tombol harus 44px')
    expect(a.category).toBe('aksesibilitas')
    expect(a.author).toBe('Desainer')
    expect(s.getState().addAnnotation(3, '   ')).toBeNull()
    expect(s.getState().addAnnotation(1, 'page')).toBeNull() // pages cannot be annotated
    expect(s.getState().addAnnotation(999, 'x')).toBeNull()

    s.getState().setDevMode(true)
    const b = s.getState().addAnnotation(2, 'Pakai grid 12 kolom')!
    expect(b.author).toBe('Developer')
    expect(b.category).toBe('umum')
    expect(s.getState().updateAnnotation(a.id, { text: 'Min 48px', category: 'spesifikasi' })).toBe(true)
    expect(s.getState().updateAnnotation(a.id, { text: 'Min 48px' })).toBe(false) // no change
    expect(s.getState().updateAnnotation(a.id, { text: ' ' })).toBe(false)
    const upd = s.getState().annotations.find((x) => x.id === a.id)!
    expect(upd).toMatchObject({ text: 'Min 48px', category: 'spesifikasi' })
    expect(s.getState().toggleAnnotationResolved(a.id)).toBe(true)
    expect(s.getState().annotations.find((x) => x.id === a.id)!.resolved).toBe(true)
    s.getState().toggleAnnotationResolved(a.id)
    expect(s.getState().annotations.find((x) => x.id === a.id)!.resolved).toBeUndefined()
    s.getState().openAnnotation(b.id)
    expect(s.getState().annotationPopover).toEqual({ kind: 'view', id: b.id })
    expect(s.getState().selection).toEqual([2])
    expect(s.getState().removeAnnotation(b.id)).toBe(true)
    expect(s.getState().annotationPopover).toBeNull()
    expect(s.getState().annotations.map((x) => x.id)).toEqual([a.id])
    expect(s.getState().removeAnnotation(b.id)).toBe(false)
  })

  it('numbers pins globally by creation time; edits and resolve keep numbers, delete closes the gap', () => {
    vi.useFakeTimers()
    const { s } = setup()
    vi.setSystemTime(new Date('2026-01-01T10:00:00Z'))
    const a = s.getState().addAnnotation(3, 'a')!
    const b = s.getState().addAnnotation(11, 'b')! // same millisecond: insertion order wins
    vi.setSystemTime(new Date('2026-01-01T11:00:00Z'))
    const c = s.getState().addAnnotation(2, 'c')!
    let nums = annotationNumbers(s.getState().annotations)
    expect([nums.get(a.id), nums.get(b.id), nums.get(c.id)]).toEqual([1, 2, 3])
    vi.setSystemTime(new Date('2026-01-02T00:00:00Z'))
    s.getState().updateAnnotation(a.id, { text: 'a2' })
    s.getState().toggleAnnotationResolved(b.id)
    nums = annotationNumbers(s.getState().annotations)
    expect([nums.get(a.id), nums.get(b.id), nums.get(c.id)]).toEqual([1, 2, 3])
    // createdAt decides first; stored order only breaks exact ties.
    expect(sortAnnotations([...s.getState().annotations].reverse()).map((x) => x.text)).toEqual(['b', 'a2', 'c'])
    s.getState().removeAnnotation(a.id)
    nums = annotationNumbers(s.getState().annotations)
    expect([nums.get(b.id), nums.get(c.id)]).toEqual([1, 2])
  })

  it('persists per document outside the document and restores on reload', () => {
    const storage = memoryStorage()
    const { s } = setup(storage)
    const a = s.getState().addAnnotation(3, 'catatan', { category: 'interaksi', offset: { x: 5, y: 6 } })!
    s.getState().toggleAnnotationResolved(a.id)
    const raw = JSON.parse(storage.getItem(storageKeys.annotations('doc#1'))!)
    expect(raw.version).toBe(1)
    expect(raw.items).toHaveLength(1)
    expect(s.getState().document!.comments).toEqual([]) // document untouched
    expect(JSON.stringify(s.getState().baseDocument)).not.toContain('catatan')

    const s2 = createDevModeStore({ storage })
    s2.getState().loadFile(file())
    expect(s2.getState().annotations).toEqual(s.getState().annotations)
    // Another document does not see them.
    const s3 = createDevModeStore({ storage })
    s3.getState().loadFile({ ...file(), key: 'other#2' })
    expect(s3.getState().annotations).toEqual([])
    s2.getState().removeAnnotation(a.id)
    expect(storage.getItem(storageKeys.annotations('doc#1'))).toBeNull()
  })

  it('parses stored data tolerantly', () => {
    const list = parseStoredAnnotations({
      version: 1,
      items: [
        { id: 'x', nodeId: 3, text: 't', createdAt: '2026-01-01', category: 'bogus', offset: { x: 'a', y: 1 } },
        { id: 'x', nodeId: 3, text: 'dup', createdAt: '2026-01-01' },
        { id: 'y', nodeId: '3', text: 't', createdAt: '2026-01-01' },
        null,
      ],
    })
    expect(list).toEqual([{ id: 'x', nodeId: 3, text: 't', createdAt: '2026-01-01', updatedAt: '2026-01-01' }])
    expect(parseStoredAnnotations('garbage')).toEqual([])
  })

  it('keeps notes whose element was deleted and marks them as missing', () => {
    const { s } = setup()
    const a = s.getState().addAnnotation(3, 'label note')!
    const d = s.getState().document!
    expect(annotationTargetExists(d, a)).toBe(true)
    expect(pinAnchor(d, a)).toEqual({ x: 150, y: 70 }) // top-right corner by default
    expect(pinAnchor(d, { ...a, offset: { x: 0, y: 17 } })).toEqual({ x: 110, y: 87 })
    s.getState().deleteNodes([3])
    expect(s.getState().annotations).toHaveLength(1)
    expect(annotationTargetExists(s.getState().document, a)).toBe(false)
    expect(pinAnchor(s.getState().document!, a)).toBeNull()
    expect(s.getState().revealAnnotation(a.id)).toBe(false)
    expect(s.getState().openAnnotation(a.id)).toBe(false)
    s.getState().undo()
    expect(annotationTargetExists(s.getState().document, a)).toBe(true)
  })

  it('reveals a note on another page and filters the list', () => {
    const { s } = setup()
    const a = s.getState().addAnnotation(3, 'a')!
    const b = s.getState().addAnnotation(11, 'b')!
    s.getState().toggleAnnotationResolved(a.id)
    expect(s.getState().revealAnnotation(b.id)).toBe(true)
    expect(s.getState().currentPageId).toBe(10)
    expect(s.getState().selection).toEqual([11])
    expect(s.getState().revealRequest).toBe(11)
    expect(s.getState().annotationFocusId).toBe(b.id)
    const list = s.getState().annotations
    expect(filterAnnotations(list, 'all', []).length).toBe(2)
    expect(filterAnnotations(list, 'open', []).map((x) => x.id)).toEqual([b.id])
    expect(filterAnnotations(list, 'selected', [3]).map((x) => x.id)).toEqual([a.id])
  })

  it('opens the new-note draft only for a single element on the current page', () => {
    const { s } = setup()
    expect(s.getState().startAnnotationDraft()).toBe(false)
    s.getState().select(3)
    expect(s.getState().startAnnotationDraft()).toBe(true)
    expect(s.getState().annotationPopover).toEqual({ kind: 'new', nodeId: 3 })
    expect(s.getState().startAnnotationDraft(11)).toBe(false) // other page
    s.getState().setPage(10)
    expect(s.getState().annotationPopover).toBeNull()
    s.getState().setShowAnnotations(false)
    s.getState().select(11)
    expect(s.getState().startAnnotationDraft()).toBe(true)
    expect(s.getState().showAnnotations).toBe(true)
  })

  it('does not affect Ready-for-dev change detection or the frame diff', () => {
    installChangeDetector()
    const { s } = setup()
    s.getState().markReadyForDev(2)
    const entry = s.getState().handoff['2']
    const docBefore = s.getState().document
    const diffBefore = getFrameDiff(entry, docBefore!)
    const a = s.getState().addAnnotation(3, 'catatan')!
    s.getState().updateAnnotation(a.id, { text: 'ubah', offset: { x: 1, y: 2 } })
    s.getState().toggleAnnotationResolved(a.id)
    s.getState().addAnnotation(2, 'frame note')
    expect(s.getState().document).toBe(docBefore)
    expect(s.getState().edits.nodes).toEqual({})
    expect(s.getState().undoStack).toHaveLength(0)
    expect(getFrameChangeState(s.getState(), 2)).toBe('unchanged')
    expect(getFrameDiff(s.getState().handoff['2'], s.getState().document!)).toBe(diffBefore)
    s.getState().removeAnnotation(a.id)
    expect(getFrameChangeState(s.getState(), 2)).toBe('unchanged')
    setChangeDetector(null)
  })
})
