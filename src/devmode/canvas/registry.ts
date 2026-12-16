import type { ComponentType } from 'react'
import type { DevModeState } from '../store'

/**
 * Overlay layers drawn above the design content. 'svg' overlays render inside a screen-space
 * <svg> (1 unit = 1 CSS px, use useCanvas().toScreen for coordinates); 'html' overlays render in
 * an absolutely positioned <div> with the same coordinate space. Later stages register their
 * own (measurements, padding/gap shading, annotation pins, compare diff...).
 */
export interface OverlayDef {
  id: string
  layer: 'svg' | 'html'
  /** Lower draws first (below). */
  order: number
  component: ComponentType
  /** Optional filter, e.g. (s) => s.devMode. */
  when?: (s: DevModeState) => boolean
}

const overlays = new Map<string, OverlayDef>()
const listeners = new Set<() => void>()
let snapshot: OverlayDef[] = []

export function registerOverlay(def: OverlayDef): () => void {
  overlays.set(def.id, def)
  snapshot = [...overlays.values()].sort((a, b) => a.order - b.order)
  listeners.forEach((l) => l())
  return () => {
    overlays.delete(def.id)
    snapshot = [...overlays.values()].sort((a, b) => a.order - b.order)
    listeners.forEach((l) => l())
  }
}

export function getOverlays(): OverlayDef[] {
  return snapshot
}

export function subscribeOverlays(l: () => void): () => void {
  listeners.add(l)
  return () => listeners.delete(l)
}
