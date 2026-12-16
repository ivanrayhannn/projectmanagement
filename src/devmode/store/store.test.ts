import { describe, expect, it } from 'vitest'
import { getNode } from '../model/loader'
import type { FigDocument, LoadedFile } from '../model/types'
import { createDevModeStore } from './index'
import { memoryStorage, storageKeys } from './storage'

function file(): LoadedFile {
  const document: FigDocument = {
    format: 'figcraft',
    version: 1,
    name: 'doc',
    pages: [1],
    styles: [],
    comments: [],
    variables: { collections: [], variables: [] },
    nodes: {
      '1': { id: 1, name: 'Page', type: 'page', children: [2], width: 0, height: 0 },
      '2': { id: 2, name: 'Frame', type: 'frame', parent: 1, children: [3, 4], width: 400, height: 300 },
      '3': { id: 3, name: 'Box', type: 'rectangle', parent: 2, width: 10, height: 10, transform: [1, 0, 0, 1, 5, 5] },
      '4': { id: 4, name: 'Text', type: 'text', parent: 2, width: 40, height: 17, transform: [1, 0, 0, 1, 0, 50], characters: 'Hi' },
    },
  }
  return { document, key: 'doc#00000000', fileName: 'doc.figcraft' }
}

describe('store', () => {
  it('applies edits as an overlay and persists them per document', () => {
    const storage = memoryStorage()
    const s = createDevModeStore({ storage })
    const f = file()
    s.getState().loadFile(f)
    expect(s.getState().updateNode(3, { width: 20 })).toBe(true)
    expect(getNode(s.getState().document!, 3)!.width).toBe(20)
    expect(f.document.nodes['3'].width).toBe(10)
    expect(storage.getItem(storageKeys.edits(f.key))).toContain('"width":20')

    // A new store for the same document restores the edits.
    const s2 = createDevModeStore({ storage })
    s2.getState().loadFile(file())
    expect(getNode(s2.getState().document!, 3)!.width).toBe(20)
  })

  it('undo/redo and gestures', () => {
    const s = createDevModeStore({ storage: memoryStorage() })
    s.getState().loadFile(file())
    s.getState().beginGesture()
    s.getState().updateNode(3, { transform: [1, 0, 0, 1, 6, 5] })
    s.getState().updateNode(3, { transform: [1, 0, 0, 1, 9, 5] })
    s.getState().endGesture()
    expect(s.getState().undoStack.length).toBe(1)
    s.getState().deleteNodes([4])
    expect(getNode(s.getState().document!, 4)).toBeUndefined()
    expect(s.getState().undo()).toBe(true)
    expect(getNode(s.getState().document!, 4)).toBeDefined()
    expect(s.getState().undo()).toBe(true)
    expect(getNode(s.getState().document!, 3)!.transform![4]).toBe(5)
    expect(s.getState().redo()).toBe(true)
    expect(getNode(s.getState().document!, 3)!.transform![4]).toBe(9)
  })

  it('Dev Mode blocks every document edit but keeps selection and hover', () => {
    const s = createDevModeStore({ storage: memoryStorage() })
    s.getState().loadFile(file())
    s.getState().updateNode(3, { width: 30 })
    s.getState().setDevMode(true)
    const doc = s.getState().document
    const edits = s.getState().edits

    expect(s.getState().canEdit()).toBe(false)
    expect(s.getState().updateNode(3, { width: 99 })).toBe(false)
    expect(s.getState().deleteNodes([3])).toBe(false)
    expect(s.getState().beginGesture()).toBe(false)
    expect(s.getState().startTextEdit(4)).toBe(false)
    expect(s.getState().undo()).toBe(false)
    expect(s.getState().redo()).toBe(false)
    expect(s.getState().resetEdits()).toBe(false)
    expect(s.getState().document).toBe(doc)
    expect(s.getState().edits).toBe(edits)

    s.getState().select(3)
    s.getState().setHover(4)
    expect(s.getState().selection).toEqual([3])
    expect(s.getState().hoverId).toBe(4)

    s.getState().toggleDevMode()
    expect(s.getState().updateNode(3, { width: 99 })).toBe(true)
  })

  it('entering Dev Mode cancels text editing and persists the mode', () => {
    const storage = memoryStorage()
    const s = createDevModeStore({ storage })
    s.getState().loadFile(file())
    expect(s.getState().startTextEdit(4)).toBe(true)
    s.getState().toggleDevMode()
    expect(s.getState().editingTextId).toBeNull()
    expect(createDevModeStore({ storage }).getState().devMode).toBe(true)
  })

  it('viewport zoomToRect centres the rect', () => {
    const s = createDevModeStore({ storage: memoryStorage() })
    s.getState().setCanvasSize(1000, 800)
    s.getState().zoomToRect({ x: 0, y: 0, width: 476, height: 352 }, 24)
    const v = s.getState().viewport
    expect(v.zoom).toBeCloseTo(2)
    expect(v.x).toBeCloseTo(24)
    expect(v.y).toBeCloseTo(48)
  })
})

describe('inspect slice', () => {
  it('persists the colour format and the active Inspect tab', () => {
    const storage = memoryStorage()
    const store = createDevModeStore({ storage })
    expect(store.getState().colorFormat).toBe('hex')
    expect(store.getState().inspectTab).toBe('inspect')
    store.getState().setColorFormat('hsl')
    store.getState().setInspectTab('code')
    // Unknown formats are ignored.
    store.getState().setColorFormat('cmyk' as never)
    expect(storage.getItem(storageKeys.colorFormat)).toBe('"hsl"')
    const again = createDevModeStore({ storage })
    expect(again.getState().colorFormat).toBe('hsl')
    expect(again.getState().inspectTab).toBe('code')
  })
})
