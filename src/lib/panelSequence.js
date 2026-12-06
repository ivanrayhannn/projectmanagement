// The ordered list of issues behind the task panel, so the panel can step to the previous and next
// one. A list page (the Kanban board) sets it while it is on screen, in the order its cards show,
// and clears it when it goes away. Without a list the panel shows no stepping.
import { useSyncExternalStore } from 'react'

let ids = []
const listeners = new Set()

export function setPanelSequence(next) {
  if (next.length === ids.length && next.every((id, i) => id === ids[i])) return
  ids = next
  listeners.forEach(fn => fn())
}

const subscribe = fn => {
  listeners.add(fn)
  return () => listeners.delete(fn)
}

/** The issue ids in the order the current list shows them ([] when no list is on screen). */
export const usePanelSequence = () => useSyncExternalStore(subscribe, () => ids, () => ids)
