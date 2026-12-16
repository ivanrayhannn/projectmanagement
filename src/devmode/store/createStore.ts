// Minimal external store (no library) used with React's useSyncExternalStore.

export type Listener = () => void
export type SetState<S> = (partial: Partial<S> | ((state: S) => Partial<S>)) => void
export type GetState<S> = () => S

export interface Store<S> {
  getState: GetState<S>
  setState: SetState<S>
  subscribe: (listener: Listener) => () => void
}

export function createStore<S extends object>(init: (set: SetState<S>, get: GetState<S>) => S): Store<S> {
  let state: S
  const listeners = new Set<Listener>()
  const get: GetState<S> = () => state
  const set: SetState<S> = (partial) => {
    const next = typeof partial === 'function' ? partial(state) : partial
    if (!next || Object.keys(next).length === 0) return
    let changed = false
    for (const k of Object.keys(next) as (keyof S)[]) {
      if (!Object.is(state[k], next[k])) { changed = true; break }
    }
    if (!changed) return
    state = { ...state, ...next }
    listeners.forEach((l) => l())
  }
  state = init(set, get)
  return {
    getState: get,
    setState: set,
    subscribe(listener) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
  }
}
