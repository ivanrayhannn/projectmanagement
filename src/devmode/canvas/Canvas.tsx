import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { computeAbsoluteBounds, getNode } from '../model/loader'
import { useStore, useStoreApi } from '../store/react'
import { CanvasContext, makeToScreen, type CanvasApi } from './CanvasContext'
import { useCanvasInteractions } from './interactions'
import './overlays'
import { getOverlays, subscribeOverlays } from './registry'
import { NodesContext, NodeView } from './render/NodeView'
import { rgbaCss } from './render/paint'
import { clearTextLayoutCache } from './render/text'

/** Re-render text once web fonts are ready so measurements use the real font. */
function useFontsVersion(): number {
  const [v, setV] = useState(0)
  useEffect(() => {
    if (typeof document === 'undefined' || !document.fonts) return
    let alive = true
    const bump = () => {
      if (!alive) return
      clearTextLayoutCache()
      setV((x) => x + 1)
    }
    const weights = [400, 500, 600, 700]
    Promise.all(weights.map((w) => document.fonts.load(`${w} 16px "Inter Variable"`))).then(bump, bump)
    document.fonts.addEventListener?.('loadingdone', bump)
    return () => {
      alive = false
      document.fonts.removeEventListener?.('loadingdone', bump)
    }
  }, [])
  return v
}

export function Canvas() {
  const store = useStoreApi()
  const doc = useStore((s) => s.document)
  const pageId = useStore((s) => s.currentPageId)
  const viewport = useStore((s) => s.viewport)
  const canvasSize = useStore((s) => s.canvasSize)
  const editingTextId = useStore((s) => s.editingTextId)
  const fileKey = useStore((s) => s.file?.key)
  const state = useSyncExternalStore(store.subscribe, store.getState)
  const overlays = useSyncExternalStore(subscribeOverlays, getOverlays)
  const containerRef = useRef<HTMLDivElement>(null)
  const nodesRef = useRef(doc?.nodes ?? {})
  nodesRef.current = doc?.nodes ?? {}
  const fontsVersion = useFontsVersion()

  useCanvasInteractions(containerRef, store)

  useEffect(() => {
    const el = containerRef.current
    if (!el) return
    const ro = new ResizeObserver(() => store.getState().setCanvasSize(el.clientWidth, el.clientHeight))
    ro.observe(el)
    store.getState().setCanvasSize(el.clientWidth, el.clientHeight)
    return () => ro.disconnect()
  }, [store])

  // Fit the page once per (file, page) when the canvas has a size.
  const fitted = useRef<string>('')
  useEffect(() => {
    const k = `${fileKey}:${pageId}`
    if (!fileKey || pageId == null || !canvasSize.width || fitted.current === k) return
    fitted.current = k
    // A pending reveal (e.g. clicking a Ready frame on another page) wins over fit-to-page.
    if (!store.getState().consumeRevealRequest()) store.getState().zoomToFit()
  }, [fileKey, pageId, canvasSize.width, store])

  const bounds = useMemo(() => (doc && pageId != null ? computeAbsoluteBounds(doc, pageId) : new Map()), [doc, pageId])

  const api = useMemo<CanvasApi | null>(() => {
    if (!doc || pageId == null) return null
    const toScreen = makeToScreen(viewport)
    return {
      document: doc,
      pageId,
      viewport,
      bounds,
      boundsOf: (id) => bounds.get(id),
      toScreen,
      toScreenPoint: (x, y) => ({ x: x * viewport.zoom + viewport.x, y: y * viewport.zoom + viewport.y }),
      toPage: (sx, sy) => ({ x: (sx - viewport.x) / viewport.zoom, y: (sy - viewport.y) / viewport.zoom }),
    }
  }, [doc, pageId, viewport, bounds])

  const page = doc && pageId != null ? getNode(doc, pageId) : undefined
  const bg = page?.background ? rgbaCss(page.background) : '#f5f5f5'
  const visibleOverlays = overlays.filter((o) => !o.when || o.when(state))

  return (
    <div ref={containerRef} className="canvas" data-testid="canvas" style={{ background: bg }}>
      {api && page && (
        <CanvasContext.Provider value={api}>
          <NodesContext.Provider value={nodesRef}>
            <svg className="canvas-content" data-testid="canvas-content" width="100%" height="100%">
              {editingTextId != null && <style>{`[data-node-id="${editingTextId}"] text { visibility: hidden; }`}</style>}
              <g transform={`translate(${viewport.x} ${viewport.y}) scale(${viewport.zoom})`}>
                {(page.children ?? []).map((cid) => {
                  const n = getNode(doc!, cid)
                  return n ? <NodeView key={cid} node={n} fontsVersion={fontsVersion} /> : null
                })}
              </g>
            </svg>
            <svg className="canvas-overlay" data-testid="canvas-overlay" width="100%" height="100%">
              {visibleOverlays.filter((o) => o.layer === 'svg').map((o) => <o.component key={o.id} />)}
            </svg>
            <div className="canvas-overlay-html">
              {visibleOverlays.filter((o) => o.layer === 'html').map((o) => <o.component key={o.id} />)}
            </div>
          </NodesContext.Provider>
        </CanvasContext.Provider>
      )}
    </div>
  )
}
