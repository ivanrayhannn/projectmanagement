import { readJSON, storageKeys, writeJSON } from '../storage'
import type { DevModeSlice, Slice } from '../types'

export const createDevModeSlice: Slice<DevModeSlice> = ({ set, get, storage }) => ({
  devMode: readJSON<boolean>(storage, storageKeys.devMode) === true,

  setDevMode(on) {
    if (get().devMode === on) return
    if (on && get().gestureActive) get().endGesture()
    // Leaving design mode cancels any text edit in progress.
    set({ devMode: on, editingTextId: on ? null : get().editingTextId })
    writeJSON(storage, storageKeys.devMode, on)
  },

  toggleDevMode() {
    get().setDevMode(!get().devMode)
  },
})
