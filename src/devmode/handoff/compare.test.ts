import { describe, expect, it } from 'vitest'
import type { FigDocument, LoadedFile } from '../model/types'
import { createDevModeStore } from '../store'
import { memoryStorage, onStorageWriteFailure, resetStorageWriteFailure, writeJSON, type KVStorage } from '../store/storage'
import { getCompareDiff, getFrameDiff, handoffFrameOf, installChangeDetector } from './compare'
import { getFrameChangeState, setChangeDetector } from './selectors'

function doc(): FigDocument {
  return {
    format: 'figcraft', version: 1, name: 'doc', pages: [1], styles: [], comments: [], variables: { collections: [], variables: [] },
    nodes: {
      '1': { id: 1, name: 'Page', type: 'page', children: [2, 6], width: 0, height: 0 },
      '2': { id: 2, name: 'Frame', type: 'frame', parent: 1, children: [3], width: 400, height: 300 },
      '3': { id: 3, name: 'Label', type: 'text', parent: 2, width: 40, height: 17, characters: 'Hi' },
      '6': { id: 6, name: 'Other', type: 'frame', parent: 1, children: [], width: 50, height: 50, transform: [1, 0, 0, 1, 600, 0] },
    },
  }
}
const file = (): LoadedFile => ({ document: doc(), key: 'doc#1', fileName: 'doc.figcraft' })

describe('change detector and Compare state', () => {
  it('flags changes, clears them on undo and on remark, and caches per snapshot', () => {
    installChangeDetector()
    const s = createDevModeStore({ storage: memoryStorage() })
    s.getState().loadFile(file())
    s.getState().markReadyForDev(2)
    expect(getFrameChangeState(s.getState(), 2)).toBe('unchanged')
    s.getState().updateNode(3, { characters: 'Halo' })
    expect(getFrameChangeState(s.getState(), 2)).toBe('changed')
    const d1 = getFrameDiff(s.getState().handoff['2'], s.getState().document!)
    expect(getFrameDiff(s.getState().handoff['2'], s.getState().document!)).toBe(d1) // same (snapshot, document)
    s.getState().undo()
    const clean = getFrameDiff(s.getState().handoff['2'], s.getState().document!)
    // Edit outside an untouched frame: the frame root keeps its identity, the cached diff is reused.
    s.getState().updateNode(6, { width: 80 })
    expect(getFrameDiff(s.getState().handoff['2'], s.getState().document!)).toBe(clean)
    s.getState().undo()
    expect(getFrameChangeState(s.getState(), 2)).toBe('unchanged')
    s.getState().updateNode(3, { characters: 'Halo' })
    expect(getFrameChangeState(s.getState(), 2)).toBe('changed')
    s.getState().remarkReady(2)
    expect(getFrameChangeState(s.getState(), 2)).toBe('unchanged')
    setChangeDetector(null)
  })

  it('opens and closes Compare in both modes', () => {
    const s = createDevModeStore({ storage: memoryStorage() })
    s.getState().loadFile(file())
    expect(s.getState().openCompare(2)).toBe(false) // not marked
    s.getState().markReadyForDev(2)
    s.getState().updateNode(3, { characters: 'Halo' })
    s.getState().setDevMode(true)
    expect(s.getState().openCompare(2)).toBe(true)
    expect(s.getState().compareFrameId).toBe(2)
    expect(s.getState().selection).toEqual([2])
    expect(getCompareDiff(s.getState())!.elements.map((e) => e.nodeId)).toEqual([3])
    expect(handoffFrameOf(s.getState(), 3)).toBe(2)
    expect(handoffFrameOf(s.getState(), 6)).toBeNull()
    s.getState().setCompareFocus(3)
    s.getState().closeCompare()
    expect(s.getState().compareFrameId).toBeNull()
    expect(s.getState().compareFocusId).toBeNull()
    expect(getCompareDiff(s.getState())).toBeNull()
  })
})

describe('storage write failures', () => {
  it('reports the first failed write once and keeps working', () => {
    resetStorageWriteFailure()
    const full: KVStorage = { getItem: () => null, removeItem: () => {}, setItem: () => { throw new DOMException('quota', 'QuotaExceededError') } }
    const calls: string[] = []
    const off = onStorageWriteFailure((key) => calls.push(key))
    expect(writeJSON(full, 'a', 1)).toBe(false)
    expect(writeJSON(full, 'b', 2)).toBe(false)
    expect(writeJSON(memoryStorage(), 'c', 3)).toBe(true)
    expect(calls).toEqual(['a'])
    off()
    resetStorageWriteFailure()
  })
})
