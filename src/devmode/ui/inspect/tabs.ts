import type { ComponentType } from 'react'
import type { FigDocument, FigNode } from '../../model/types'
import type { InspectData } from '../../inspect/properties'

/** What every Inspect panel tab receives. The panel handles the "nothing selected" case. */
export interface InspectTabProps {
  node: FigNode
  doc: FigDocument
  data: InspectData
}

export interface InspectTabDef {
  id: string
  label: string
  order: number
  component: ComponentType<InspectTabProps>
}

// Tabs of the Inspect panel. Registering an id again replaces it (T-4 swaps the Code placeholder).
const tabs = new Map<string, InspectTabDef>()
const listeners = new Set<() => void>()
let snapshot: InspectTabDef[] = []

export function registerInspectTab(def: InspectTabDef): () => void {
  tabs.set(def.id, def)
  snapshot = [...tabs.values()].sort((a, b) => a.order - b.order)
  listeners.forEach((l) => l())
  return () => {
    if (tabs.get(def.id) !== def) return
    tabs.delete(def.id)
    snapshot = [...tabs.values()].sort((a, b) => a.order - b.order)
    listeners.forEach((l) => l())
  }
}

export const getInspectTabs = () => snapshot

export function subscribeInspectTabs(l: () => void): () => void {
  listeners.add(l)
  return () => listeners.delete(l)
}
