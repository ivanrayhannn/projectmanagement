import { describe, expect, it } from 'vitest'
import { getNode } from '../model/loader'
import type { FigDocument, LoadedFile } from '../model/types'
import { createDevModeStore } from '../store'
import { memoryStorage, storageKeys } from '../store/storage'
import { importBuiltinStatus, isHandoffCandidate, parseStoredHandoff, takeSnapshot } from './model'
import { getFrameChangeState, getReadyFrames, groupByPage, setChangeDetector } from './selectors'

function doc(): FigDocument {
  return {
    format: 'figcraft',
    version: 1,
    name: 'doc',
    pages: [1, 10],
    styles: [],
    comments: [],
    variables: { collections: [], variables: [] },
    nodes: {
      '1': { id: 1, name: 'Page A', type: 'page', children: [2, 6], width: 0, height: 0 },
      '2': { id: 2, name: 'Frame A', type: 'frame', parent: 1, children: [3], width: 400, height: 300, transform: [1, 0, 0, 1, 0, 0] },
      '3': { id: 3, name: 'Card', type: 'frame', parent: 2, children: [4, 5], width: 200, height: 100, transform: [1, 0, 0, 1, 10, 10] },
      '4': { id: 4, name: 'Box', type: 'rectangle', parent: 3, width: 10, height: 10, fills: [{ type: 'solid', color: { r: 1, g: 0, b: 0, a: 1 } }] },
      '5': { id: 5, name: 'Text', type: 'text', parent: 3, width: 40, height: 17, characters: 'Hi' },
      '6': { id: 6, name: 'Loose rect', type: 'rectangle', parent: 1, width: 5, height: 5, transform: [1, 0, 0, 1, 600, 0] },
      '10': { id: 10, name: 'Page B', type: 'page', children: [11], width: 0, height: 0 },
      '11': { id: 11, name: 'Frame B', type: 'frame', parent: 10, children: [], width: 300, height: 200, transform: [1, 0, 0, 1, 0, 0] },
    },
  }
}
const file = (): LoadedFile => ({ document: doc(), key: 'doc#00000000', fileName: 'doc.figcraft' })

describe('takeSnapshot', () => {
  it('deep clones the frame and every descendant', () => {
    const d = doc()
    const snap = takeSnapshot(2, d, new Date('2026-01-02T03:04:05Z'))!
    expect(snap.rootId).toBe(2)
    expect(snap.pageId).toBe(1)
    expect(snap.takenAt).toBe('2026-01-02T03:04:05.000Z')
    expect(Object.keys(snap.nodes).sort()).toEqual(['2', '3', '4', '5'])
    expect(snap.nodes['4']).toEqual(d.nodes['4'])
    expect(snap.nodes['4']).not.toBe(d.nodes['4'])
    expect(snap.nodes['4'].fills).not.toBe(d.nodes['4'].fills)
    // Mutating the document afterwards leaves the snapshot alone.
    ;(d.nodes['4'].fills![0] as { color: { r: number } }).color.r = 0
    d.nodes['5'].characters = 'Changed'
    d.nodes['3'].children!.push(99)
    expect((snap.nodes['4'].fills![0] as { color: { r: number } }).color.r).toBe(1)
    expect(snap.nodes['5'].characters).toBe('Hi')
    expect(snap.nodes['3'].children).toEqual([4, 5])
    expect(takeSnapshot(404, d)).toBeNull()
  })

  it('only top-level frames are candidates', () => {
    const d = doc()
    expect(isHandoffCandidate(d, 2)).toBe(true)
    expect(isHandoffCandidate(d, 11)).toBe(true)
    expect(isHandoffCandidate(d, 3)).toBe(false) // nested frame
    expect(isHandoffCandidate(d, 6)).toBe(false) // top-level but not a frame
    expect(isHandoffCandidate(d, 1)).toBe(false)
  })
})

describe('handoff slice', () => {
  it('marks, persists per document and restores', () => {
    const storage = memoryStorage()
    const s = createDevModeStore({ storage })
    s.getState().loadFile(file())
    expect(s.getState().markReadyForDev(2, '  cek empty state ')).toBe(true)
    const e = s.getState().handoff['2']
    expect(e.status).toBe('ready')
    expect(e.version).toBe(1)
    expect(e.note).toBe('cek empty state')
    expect(Object.keys(e.snapshot.nodes).sort()).toEqual(['2', '3', '4', '5'])
    const raw = JSON.parse(storage.getItem(storageKeys.handoff('doc#00000000'))!)
    expect(raw.version).toBe(1)
    expect(raw.entries['2'].snapshot.rootId).toBe(2)

    const s2 = createDevModeStore({ storage })
    s2.getState().loadFile(file())
    expect(s2.getState().handoff['2'].markedAt).toBe(e.markedAt)
    // Another document does not see it.
    const s3 = createDevModeStore({ storage })
    s3.getState().loadFile({ ...file(), key: 'other#11111111' })
    expect(s3.getState().handoff).toEqual({})
  })

  it('snapshot uses the edited document and is not touched by later edits; remark refreshes it', () => {
    const s = createDevModeStore({ storage: memoryStorage() })
    s.getState().loadFile(file())
    s.getState().updateNode(4, { width: 20 })
    s.getState().markReadyForDev(2)
    s.getState().updateNode(4, { width: 30 })
    expect(s.getState().handoff['2'].snapshot.nodes['4'].width).toBe(20)
    expect(getNode(s.getState().document!, 4)!.width).toBe(30)
    expect(s.getState().remarkReady(2)).toBe(true)
    expect(s.getState().handoff['2'].snapshot.nodes['4'].width).toBe(30)
    expect(s.getState().handoff['2'].version).toBe(2)
    expect(s.getState().remarkReady(11)).toBe(false) // not marked
  })

  it('unmark removes the entry and the storage key', () => {
    const storage = memoryStorage()
    const s = createDevModeStore({ storage })
    s.getState().loadFile(file())
    s.getState().markReadyForDev(2)
    expect(s.getState().unmarkReadyForDev(2)).toBe(true)
    expect(s.getState().handoff).toEqual({})
    expect(storage.getItem(storageKeys.handoff('doc#00000000'))).toBeNull()
    expect(s.getState().unmarkReadyForDev(2)).toBe(false)
  })

  it('refuses non top-level frames and every mark/unmark in Dev Mode; completed works in Dev Mode', () => {
    const s = createDevModeStore({ storage: memoryStorage() })
    s.getState().loadFile(file())
    expect(s.getState().markReadyForDev(3)).toBe(false)
    expect(s.getState().markReadyForDev(6)).toBe(false)
    s.getState().markReadyForDev(2)
    s.getState().setDevMode(true)
    expect(s.getState().canMarkReady(11)).toBe(false)
    expect(s.getState().markReadyForDev(11)).toBe(false)
    expect(s.getState().remarkReady(2)).toBe(false)
    expect(s.getState().unmarkReadyForDev(2)).toBe(false)
    expect(s.getState().setHandoffNote(2, 'x')).toBe(false)
    expect(s.getState().handoff['11']).toBeUndefined()
    expect(s.getState().markCompleted(2)).toBe(true)
    expect(s.getState().handoff['2'].status).toBe('completed')
    expect(s.getState().handoff['2'].completedAt).toBeTruthy()
    s.getState().setDevMode(false)
    s.getState().remarkReady(2)
    expect(s.getState().handoff['2'].status).toBe('ready')
  })

  it('revealNode switches page and selects', () => {
    const s = createDevModeStore({ storage: memoryStorage() })
    s.getState().loadFile(file())
    expect(s.getState().currentPageId).toBe(1)
    s.getState().revealNode(11)
    expect(s.getState().currentPageId).toBe(10)
    expect(s.getState().selection).toEqual([11])
    expect(s.getState().revealRequest).toBe(11)
  })
})

describe('selectors', () => {
  it('getReadyFrames lists marked frames in page order, memoised and filtered to existing nodes', () => {
    const s = createDevModeStore({ storage: memoryStorage() })
    s.getState().loadFile(file())
    expect(getReadyFrames(s.getState())).toEqual([])
    s.getState().markReadyForDev(11)
    s.getState().markReadyForDev(2)
    const list = getReadyFrames(s.getState())
    expect(list.map((f) => [f.frameId, f.pageId, f.name])).toEqual([[2, 1, 'Frame A'], [11, 10, 'Frame B']])
    expect(getReadyFrames(s.getState())).toBe(list)
    expect(groupByPage(s.getState().document!, list).map((g) => [g.pageName, g.frames.length])).toEqual([['Page A', 1], ['Page B', 1]])
    s.getState().deleteNodes([11])
    expect(getReadyFrames(s.getState()).map((f) => f.frameId)).toEqual([2])
    expect(s.getState().handoff['11']).toBeDefined() // entry kept; undo brings it back
  })

  it('change state is unknown until a detector is plugged in (T-7)', () => {
    const s = createDevModeStore({ storage: memoryStorage() })
    s.getState().loadFile(file())
    s.getState().markReadyForDev(2)
    expect(getFrameChangeState(s.getState(), 2)).toBe('unknown')
    setChangeDetector(() => 'changed')
    expect(getFrameChangeState(s.getState(), 2)).toBe('changed')
    setChangeDetector(null)
  })

  it('imports built-in dev status read-only and drops malformed stored data', () => {
    const d = doc()
    d.nodes['11'].devStatus = 'READY_FOR_DEV'
    const m = importBuiltinStatus(d, {})
    expect(m['11'].status).toBe('ready')
    expect(m['2']).toBeUndefined()
    expect(parseStoredHandoff({ version: 2, entries: {} })).toEqual({})
    expect(parseStoredHandoff({ version: 1, entries: { '2': { frameId: 3 } } })).toEqual({})
  })
})
