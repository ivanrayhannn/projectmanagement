import { rectUnion } from '../../model/geometry'
import { computeAbsoluteBounds, getNode } from '../../model/loader'
import type { Slice, ViewportSlice } from '../types'

export const MIN_ZOOM = 0.02
export const MAX_ZOOM = 64

const clampZoom = (z: number) => Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, z))

export const createViewportSlice: Slice<ViewportSlice> = ({ set, get }) => ({
  viewport: { x: 0, y: 0, zoom: 1 },
  canvasSize: { width: 0, height: 0 },

  setViewport(v) {
    const cur = get().viewport
    set({ viewport: { ...cur, ...v, zoom: clampZoom(v.zoom ?? cur.zoom) } })
  },

  setCanvasSize(width, height) {
    const c = get().canvasSize
    if (c.width === width && c.height === height) return
    set({ canvasSize: { width, height } })
  },

  panBy(dx, dy) {
    const v = get().viewport
    set({ viewport: { ...v, x: v.x + dx, y: v.y + dy } })
  },

  zoomAt(factor, sx, sy) {
    const v = get().viewport
    const zoom = clampZoom(v.zoom * factor)
    const k = zoom / v.zoom
    set({ viewport: { zoom, x: sx - (sx - v.x) * k, y: sy - (sy - v.y) * k } })
  },

  zoomToRect(rect, padding = 48) {
    const { width, height } = get().canvasSize
    if (!width || !height || rect.width <= 0 || rect.height <= 0) return
    const zoom = clampZoom(Math.min((width - padding * 2) / rect.width, (height - padding * 2) / rect.height))
    set({
      viewport: {
        zoom,
        x: (width - rect.width * zoom) / 2 - rect.x * zoom,
        y: (height - rect.height * zoom) / 2 - rect.y * zoom,
      },
    })
  },

  zoomToFit() {
    const { document: doc, currentPageId } = get()
    if (!doc || currentPageId == null) return
    const bounds = computeAbsoluteBounds(doc, currentPageId)
    const page = getNode(doc, currentPageId)
    const top = (page?.children ?? []).map((id) => bounds.get(id)).filter((r) => !!r)
    const r = rectUnion(top)
    if (r) get().zoomToRect(r)
  },
})
