import { cssColor } from '../inspect/color'
import { absoluteBounds, getNode, pageOf } from '../model/loader'
import type { NodeId, Rect } from '../model/types'
import { useStore, useStoreApi } from '../store/react'
import { TYPE_ICON } from '../ui/LayersPanel'
import { getCompareDiff } from './compare'
import { oldBounds } from './CompareOverlay'
import { changeSwatch, formatChangeValue, KIND_LABEL, type ElementDiff, type PropChange } from './diff'
import { formatMarkedAt } from './HandoffBadge'
import { getFrameChangeState } from './selectors'

/** Zoom target with some context around small elements. */
function withContext(r: Rect, min = 240): Rect {
  const w = Math.max(r.width, min)
  const h = Math.max(r.height, min)
  return { x: r.x - (w - r.width) / 2, y: r.y - (h - r.height) / 2, width: w, height: h }
}

/** Button that opens Compare for a marked frame. Only rendered when the frame has changes. */
export function CompareButton({ frameId, className, label = 'Compare' }: { frameId: NodeId; className?: string; label?: string }) {
  const api = useStoreApi()
  const change = useStore((s) => getFrameChangeState(s, frameId))
  const active = useStore((s) => s.compareFrameId === frameId)
  if (change !== 'changed') return null
  return (
    <button
      type="button"
      className={`hf-compare${active ? ' is-active' : ''}${className ? ` ${className}` : ''}`}
      data-testid="compare-open"
      data-frame-id={frameId}
      title="Bandingkan dengan snapshot saat ditandai Ready for dev"
      aria-pressed={active}
      onClick={(e) => {
        e.stopPropagation()
        const s = api.getState()
        if (active) s.closeCompare()
        else s.openCompare(frameId)
      }}
    >
      {label}
    </button>
  )
}

function Value({ change, side }: { change: PropChange; side: 'before' | 'after' }) {
  const format = useStore((s) => s.colorFormat)
  const v = change[side]
  const sw = changeSwatch(change.type, v)
  return (
    <span className={`cmp-val is-${side}`} data-testid={`compare-${side}`}>
      {sw && <span className="cmp-swatch" style={{ background: cssColor(sw) }} aria-hidden />}
      <span className="cmp-val-text">{formatChangeValue(change.type, v, format)}</span>
    </span>
  )
}

function ElementItem({ el, frameId }: { el: ElementDiff; frameId: NodeId }) {
  const api = useStoreApi()
  const focused = useStore((s) => s.compareFocusId === el.nodeId)
  const diff = useStore(getCompareDiff)

  const focus = () => {
    const s = api.getState()
    const doc = s.document
    if (!doc || !diff) return
    s.setCompareFocus(el.nodeId)
    const page = pageOf(doc, frameId)
    if (page != null && page !== s.currentPageId) s.setPage(page)
    if (el.kind === 'removed') {
      // Only exists in the snapshot: show where it used to be.
      s.select(null)
      const r = oldBounds(diff, el, frameId)
      if (r) s.zoomToRect(withContext(r))
      return
    }
    s.select(el.nodeId)
    const r = absoluteBounds(doc, el.nodeId)
    if (r) s.zoomToRect(withContext(r))
  }

  const extra = el.descendants ? ` · ${el.descendants} layer di dalamnya` : ''
  return (
    <li className={`cmp-item is-${el.kind}${focused ? ' is-focused' : ''}`} data-testid="compare-element" data-node-id={el.nodeId} data-kind={el.kind}>
      <button type="button" className="cmp-item-head" onClick={focus} title="Pilih dan zoom ke elemen">
        <span className={`cmp-kind is-${el.kind}`}>{KIND_LABEL[el.kind]}</span>
        <span className={`layer-icon type-${el.nodeType}`}>{TYPE_ICON[el.nodeType] ?? '·'}</span>
        <span className="cmp-name">{el.name || `#${el.nodeId}`}</span>
      </button>
      {el.kind === 'modified' ? (
        <table className="cmp-table">
          <tbody>
            {el.changes.map((c) => (
              <tr key={c.path} data-testid="compare-change" data-path={c.path}>
                <th scope="row">{c.label}</th>
                <td><Value change={c} side="before" /></td>
                <td className="cmp-arrow" aria-label="menjadi">→</td>
                <td><Value change={c} side="after" /></td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <p className="cmp-note">{el.kind === 'added' ? `Elemen baru${extra}` : `Ada di snapshot, sudah tidak ada${extra}`}</p>
      )}
    </li>
  )
}

/** Floating panel over the canvas listing what changed in the compared frame. */
export function ComparePanel() {
  const api = useStoreApi()
  const frameId = useStore((s) => s.compareFrameId)
  const entry = useStore((s) => (s.compareFrameId == null ? undefined : s.handoff[String(s.compareFrameId)]))
  const name = useStore((s) => (s.compareFrameId == null || !s.document ? '' : getNode(s.document, s.compareFrameId)?.name ?? ''))
  const diff = useStore(getCompareDiff)
  if (frameId == null || !entry || !diff) return null
  const { counts } = diff
  return (
    <aside className="cmp-panel" data-testid="compare-panel" data-frame-id={frameId} aria-label="Perubahan sejak Ready for dev">
      <header className="cmp-header">
        <div className="cmp-title-row">
          <h2 className="cmp-title">Perubahan</h2>
          <button type="button" className="cmp-close" data-testid="compare-close" aria-label="Tutup Compare" title="Tutup Compare" onClick={() => api.getState().closeCompare()}>×</button>
        </div>
        <p className="cmp-sub" title={name}>
          <strong>{name}</strong> dibanding snapshot v{entry.version} ({formatMarkedAt(entry.snapshot.takenAt)})
        </p>
        {diff.changed && (
          <p className="cmp-counts" data-testid="compare-counts">
            {counts.modified > 0 && <span className="cmp-kind is-modified">{counts.modified} diubah</span>}
            {counts.added > 0 && <span className="cmp-kind is-added">{counts.added} ditambah</span>}
            {counts.removed > 0 && <span className="cmp-kind is-removed">{counts.removed} dihapus</span>}
          </p>
        )}
      </header>
      {diff.changed ? (
        <ul className="cmp-list" data-testid="compare-list">
          {diff.elements.map((el) => <ElementItem key={`${el.kind}-${el.nodeId}`} el={el} frameId={frameId} />)}
        </ul>
      ) : (
        <p className="cmp-empty" data-testid="compare-empty">Tidak ada perubahan sejak snapshot.</p>
      )}
    </aside>
  )
}
