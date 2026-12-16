import { getNode } from '../../model/loader'
import type { NodeId } from '../../model/types'
import type { SelectionSlice, Slice } from '../types'

export const createSelectionSlice: Slice<SelectionSlice> = ({ set, get }) => ({
  selection: [],
  hoverId: null,
  editingTextId: null,

  select(ids, opts) {
    const list: NodeId[] = ids == null ? [] : Array.isArray(ids) ? ids : [ids]
    if (opts?.additive) {
      const cur = new Set(get().selection)
      for (const id of list) {
        if (cur.has(id)) cur.delete(id)
        else cur.add(id)
      }
      set({ selection: [...cur] })
    } else {
      const prev = get().selection
      if (prev.length === list.length && prev.every((v, i) => v === list[i])) return
      set({ selection: list })
    }
  },

  setHover(id) {
    set({ hoverId: id })
  },

  startTextEdit(id) {
    const s = get()
    if (!s.canEdit()) return false
    if (getNode(s.document!, id)?.type !== 'text') return false
    set({ editingTextId: id, selection: [id] })
    return true
  },

  stopTextEdit() {
    set({ editingTextId: null })
  },
})
