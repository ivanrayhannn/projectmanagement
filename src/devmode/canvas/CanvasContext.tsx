import { createContext, useContext } from 'react'
import type { FigDocument, NodeId, Rect } from '../model/types'
import type { Viewport } from '../store'

export interface CanvasApi {
  document: FigDocument
  pageId: NodeId
  viewport: Viewport
  /** Absolute (page) bounds of a node on the current page. */
  boundsOf: (id: NodeId) => Rect | undefined
  /** All absolute bounds on the current page. */
  bounds: Map<NodeId, Rect>
  toScreen: (r: Rect) => Rect
  toScreenPoint: (x: number, y: number) => { x: number; y: number }
  toPage: (sx: number, sy: number) => { x: number; y: number }
}

export const CanvasContext = createContext<CanvasApi | null>(null)

export function useCanvas(): CanvasApi {
  const c = useContext(CanvasContext)
  if (!c) throw new Error('useCanvas must be used inside <Canvas>')
  return c
}

export function makeToScreen(v: Viewport) {
  return (r: Rect): Rect => ({ x: r.x * v.zoom + v.x, y: r.y * v.zoom + v.y, width: r.width * v.zoom, height: r.height * v.zoom })
}
