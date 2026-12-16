import type { ComponentType } from 'react'

/**
 * Side panel slots. Panels declare a side and the mode they show in ('design', 'dev' or
 * 'both'). T-3 can register the Inspect panel with { side: 'right', mode: 'dev' }.
 */
export interface PanelDef {
  id: string
  title: string
  side: 'left' | 'right'
  mode: 'design' | 'dev' | 'both'
  order: number
  component: ComponentType
}

const panels = new Map<string, PanelDef>()
const listeners = new Set<() => void>()
let snapshot: PanelDef[] = []

const refresh = () => {
  snapshot = [...panels.values()].sort((a, b) => a.order - b.order)
  listeners.forEach((l) => l())
}

export function registerPanel(def: PanelDef): () => void {
  panels.set(def.id, def)
  refresh()
  return () => {
    panels.delete(def.id)
    refresh()
  }
}

export function getPanels(): PanelDef[] {
  return snapshot
}

export function subscribePanels(l: () => void): () => void {
  listeners.add(l)
  return () => listeners.delete(l)
}

export function panelsFor(all: PanelDef[], side: 'left' | 'right', devMode: boolean): PanelDef[] {
  return all.filter((p) => p.side === side && (p.mode === 'both' || p.mode === (devMode ? 'dev' : 'design')))
}
