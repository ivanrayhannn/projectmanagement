import { createContext, useContext, useSyncExternalStore, type ReactNode } from 'react'
import type { DevModeState, DevModeStore } from './index'

const StoreContext = createContext<DevModeStore | null>(null)

export function StoreProvider({ store, children }: { store: DevModeStore; children: ReactNode }) {
  return <StoreContext.Provider value={store}>{children}</StoreContext.Provider>
}

export function useStoreApi(): DevModeStore {
  const s = useContext(StoreContext)
  if (!s) throw new Error('StoreProvider missing')
  return s
}

/** Subscribe to a slice of state. The selector must return a stable value (no new objects). */
export function useStore<T>(selector: (s: DevModeState) => T): T {
  const store = useStoreApi()
  return useSyncExternalStore(store.subscribe, () => selector(store.getState()), () => selector(store.getState()))
}
