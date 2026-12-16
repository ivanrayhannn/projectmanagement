import { useEffect, useMemo, useState, type CSSProperties } from 'react'
import { useCanvas } from '../canvas/CanvasContext'
import { getNode } from '../model/loader'
import type { NodeId } from '../model/types'
import { useStore, useStoreApi } from '../store/react'
import { AnnotationForm } from './AnnotationForm'
import { formatTime, snippet } from './format'
import { annotationNumbers, categoryOf, type Annotation } from './model'

const PIN = 22
const POPOVER_W = 280

interface PinPos { a: Annotation; n: number; x: number; y: number }

/** Screen positions of the pins on the current page. Notes on the same corner fan out leftwards. */
function usePins(): PinPos[] {
  const list = useStore((s) => s.annotations)
  const { bounds, toScreenPoint } = useCanvas()
  return useMemo(() => {
    const nums = annotationNumbers(list)
    const stack = new Map<NodeId, number>()
    const out: PinPos[] = []
    for (const a of [...list].sort((x, y) => nums.get(x.id)! - nums.get(y.id)!)) {
      const r = bounds.get(a.nodeId)
      if (!r) continue // element deleted or on another page
      const o = a.offset ?? { x: r.width, y: 0 }
      const p = toScreenPoint(r.x + o.x, r.y + o.y)
      let x = p.x
      if (!a.offset) {
        const i = stack.get(a.nodeId) ?? 0
        stack.set(a.nodeId, i + 1)
        x -= i * (PIN + 2)
      }
      out.push({ a, n: nums.get(a.id)!, x: Math.round(x), y: Math.round(p.y) })
    }
    return out
  }, [list, bounds, toScreenPoint])
}

function popoverStyle(x: number, y: number, canvas: { width: number; height: number }): CSSProperties {
  let left = x + PIN / 2 + 8
  if (left + POPOVER_W > canvas.width - 8) left = Math.max(8, x - PIN / 2 - 8 - POPOVER_W)
  const top = Math.max(8, Math.min(y - PIN / 2, canvas.height - 260))
  return { left, top, width: POPOVER_W }
}

function DetailView({ pin }: { pin: PinPos }) {
  const api = useStoreApi()
  const { document: doc } = useCanvas()
  const [confirm, setConfirm] = useState(false)
  const { a, n } = pin
  const cat = categoryOf(a)
  const name = getNode(doc, a.nodeId)?.name ?? ''
  const s = () => api.getState()
  return (
    <>
      <div className="ann-pop-head">
        <span className="ann-num" style={{ ['--cat' as string]: cat.color }}>{n}</span>
        <span className="ann-pop-cat" style={{ color: cat.color }}>{cat.label}</span>
        {a.resolved && <span className="ann-resolved-badge" data-testid="annotation-resolved-badge">Selesai</span>}
        <button type="button" className="ann-close" aria-label="Tutup" onClick={() => s().closeAnnotationPopover()}>×</button>
      </div>
      <p className="ann-pop-el" title={name}>{name}</p>
      <p className="ann-pop-text" data-testid="annotation-popover-text">{a.text}</p>
      <p className="ann-pop-meta">
        {a.author ? `${a.author} · ` : ''}
        {formatTime(a.createdAt)}
        {a.updatedAt !== a.createdAt ? ` · diubah ${formatTime(a.updatedAt)}` : ''}
      </p>
      {confirm ? (
        <div className="ann-pop-actions">
          <span className="ann-confirm">Hapus anotasi ini?</span>
          <button type="button" onClick={() => setConfirm(false)}>Batal</button>
          <button type="button" className="ann-danger" data-testid="annotation-delete-confirm" onClick={() => s().removeAnnotation(a.id)}>Hapus</button>
        </div>
      ) : (
        <div className="ann-pop-actions">
          <button type="button" data-testid="annotation-edit" onClick={() => s().openAnnotation(a.id, 'edit')}>Edit</button>
          <button type="button" data-testid="annotation-resolve" onClick={() => s().toggleAnnotationResolved(a.id)}>
            {a.resolved ? 'Buka lagi' : 'Tandai selesai'}
          </button>
          <button type="button" className="ann-danger" data-testid="annotation-delete" onClick={() => setConfirm(true)}>Hapus</button>
        </div>
      )}
    </>
  )
}

function Popover({ pins }: { pins: PinPos[] }) {
  const api = useStoreApi()
  const pop = useStore((s) => s.annotationPopover)
  const canvasSize = useStore((s) => s.canvasSize)
  const { bounds, toScreenPoint, document: doc } = useCanvas()

  // Click anywhere else (canvas, panels, toolbar) closes the popover.
  useEffect(() => {
    if (!pop) return
    const onDown = (e: PointerEvent) => {
      const t = e.target as Element | null
      if (t?.closest?.('.ann-popover, .ann-pin')) return
      api.getState().closeAnnotationPopover()
    }
    document.addEventListener('pointerdown', onDown, true)
    return () => document.removeEventListener('pointerdown', onDown, true)
  }, [pop, api])

  if (!pop) return null
  if (pop.kind === 'new') {
    const r = bounds.get(pop.nodeId)
    if (!r) return null
    const p = toScreenPoint(r.x + r.width, r.y)
    const name = getNode(doc, pop.nodeId)?.name ?? ''
    return (
      <div className="ann-popover" data-canvas-ui="" data-testid="annotation-popover" data-kind="new" style={popoverStyle(p.x, p.y, canvasSize)}>
        <div className="ann-pop-head">
          <span className="ann-pop-title">Anotasi baru</span>
          <button type="button" className="ann-close" aria-label="Tutup" onClick={() => api.getState().closeAnnotationPopover()}>×</button>
        </div>
        <p className="ann-pop-el" title={name}>{name}</p>
        <AnnotationForm
          submitLabel="Simpan"
          onCancel={() => api.getState().closeAnnotationPopover()}
          onSubmit={(text, category) => {
            const a = api.getState().addAnnotation(pop.nodeId, text, { category })
            api.setState({ annotationPopover: null, annotationFocusId: a?.id ?? null })
          }}
        />
      </div>
    )
  }
  const pin = pins.find((p) => p.a.id === pop.id)
  if (!pin) return null
  return (
    <div className="ann-popover" data-canvas-ui="" data-testid="annotation-popover" data-kind={pop.kind} data-annotation-id={pin.a.id} style={popoverStyle(pin.x, pin.y, canvasSize)}>
      {pop.kind === 'edit' ? (
        <>
          <div className="ann-pop-head">
            <span className="ann-num" style={{ ['--cat' as string]: categoryOf(pin.a).color }}>{pin.n}</span>
            <span className="ann-pop-title">Edit anotasi</span>
          </div>
          <AnnotationForm
            key={pin.a.id}
            initialText={pin.a.text}
            initialCategory={categoryOf(pin.a).id}
            submitLabel="Simpan"
            onCancel={() => api.getState().openAnnotation(pin.a.id)}
            onSubmit={(text, category) => {
              api.getState().updateAnnotation(pin.a.id, { text, category })
              api.getState().openAnnotation(pin.a.id)
            }}
          />
        </>
      ) : (
        <DetailView key={pin.a.id} pin={pin} />
      )}
    </div>
  )
}

/** Numbered pins (constant screen size) plus hover tooltip and the detail/new-note popover. */
export function AnnotationsOverlay() {
  const api = useStoreApi()
  const pins = usePins()
  const hoverId = useStore((s) => s.annotationHoverId)
  const focusId = useStore((s) => s.annotationFocusId)
  const pop = useStore((s) => s.annotationPopover)
  const openId = pop && pop.kind !== 'new' ? pop.id : null
  const hovered = hoverId && hoverId !== openId ? pins.find((p) => p.a.id === hoverId) : undefined
  return (
    <div className="ann-layer" data-testid="annotation-layer">
      {pins.map(({ a, n, x, y }) => {
        const cat = categoryOf(a)
        const cls = `ann-pin${a.resolved ? ' is-resolved' : ''}${a.id === focusId ? ' is-focus' : ''}${a.id === openId ? ' is-open' : ''}`
        return (
          <button
            key={a.id}
            type="button"
            className={cls}
            data-canvas-ui=""
            data-testid="annotation-pin"
            data-annotation-id={a.id}
            data-number={n}
            data-resolved={a.resolved || undefined}
            aria-label={`Anotasi ${n}: ${snippet(a.text, 60)}`}
            style={{ left: x, top: y, ['--cat' as string]: cat.color }}
            onMouseEnter={() => api.getState().setAnnotationHover(a.id)}
            onMouseLeave={() => api.getState().setAnnotationHover(null)}
            onClick={() => {
              const s = api.getState()
              if (openId === a.id) s.closeAnnotationPopover()
              else s.openAnnotation(a.id)
            }}
          >
            {a.resolved ? '✓' : n}
          </button>
        )
      })}
      {hovered && (
        <div className="ann-tooltip" data-testid="annotation-tooltip" style={{ left: hovered.x + PIN / 2 + 6, top: hovered.y - PIN / 2 }}>
          <strong>#{hovered.n} · {categoryOf(hovered.a).label}{hovered.a.resolved ? ' · selesai' : ''}</strong>
          <span>{snippet(hovered.a.text, 120)}</span>
        </div>
      )}
      <Popover pins={pins} />
    </div>
  )
}

/** Thin outline of the element whose pin (or list item) is hovered. */
export function AnnotationHoverOutline() {
  const hoverId = useStore((s) => s.annotationHoverId)
  const a = useStore((s) => (hoverId ? s.annotations.find((x) => x.id === hoverId) : undefined))
  const { boundsOf, toScreen } = useCanvas()
  const b = a ? boundsOf(a.nodeId) : undefined
  if (!a || !b) return null
  const r = toScreen(b)
  return (
    <rect
      className="ov-ann-outline"
      data-testid="annotation-outline"
      x={r.x}
      y={r.y}
      width={Math.max(0, r.width)}
      height={Math.max(0, r.height)}
      style={{ stroke: categoryOf(a).color }}
    />
  )
}
