import { createStore, type Store } from './createStore'
import { createAnnotationsSlice } from './slices/annotations'
import { createDevModeSlice } from './slices/devmode'
import { createDocumentSlice } from './slices/document'
import { createEditsSlice } from './slices/edits'
import { createHandoffSlice } from './slices/handoff'
import { createInspectSlice } from './slices/inspect'
import { createSelectionSlice } from './slices/selection'
import { createViewportSlice } from './slices/viewport'
import { defaultStorage, type KVStorage } from './storage'
import type { DevModeState } from './types'

export type { DevModeState, Viewport } from './types'
export type DevModeStore = Store<DevModeState>

/**
 * Build the app store from slices. Later stages add their own slice files under
 * store/slices/ and spread them in here (inspect, export, snapshots, compare, annotations).
 */
export function createDevModeStore(opts: { storage?: KVStorage } = {}): DevModeStore {
  const storage = opts.storage ?? defaultStorage()
  return createStore<DevModeState>((set, get) => {
    const ctx = { set, get, storage }
    return {
      ...createDocumentSlice(ctx),
      ...createSelectionSlice(ctx),
      ...createViewportSlice(ctx),
      ...createDevModeSlice(ctx),
      ...createEditsSlice(ctx),
      ...createInspectSlice(ctx),
      ...createHandoffSlice(ctx),
      ...createAnnotationsSlice(ctx),
    }
  })
}
