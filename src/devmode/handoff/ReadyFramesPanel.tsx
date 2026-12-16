import { useEffect, useMemo, useState, type MouseEvent } from 'react'
import { ancestorsOf, getNode, pageOf } from '../model/loader'
import type { NodeId } from '../model/types'
import { useStore, useStoreApi } from '../store/react'
import { LayerRow, LayersTree, PagesList, TYPE_ICON } from '../ui/LayersPanel'
import { CompareButton } from './ComparePanel'
import { HandoffBadge } from './HandoffBadge'
import { getFrameChangeState, getReadyFrames, groupByPage, type ReadyFrame } from './selectors'

export const EMPTY_TEXT = 'Belum ada frame yang ditandai Ready for dev. Minta desainer menandainya di mode desain.'

function FrameRow({ frame, expanded, toggle, onSelect }: { frame: ReadyFrame; expanded: Set<NodeId>; toggle: (id: NodeId) => void; onSelect: (id: NodeId, e: MouseEvent) => void }) {
  const api = useStoreApi()
  const doc = useStore((s) => s.document)!
  const selected = useStore((s) => s.selection.includes(frame.frameId))
  const hovered = useStore((s) => s.hoverId === frame.frameId)
  const change = useStore((s) => getFrameChangeState(s, frame.frameId))
  const node = getNode(doc, frame.frameId)!
  const open = expanded.has(frame.frameId)
  const hasChildren = !!node.children?.length
  return (
    <li className="hf-frame" data-testid="ready-frame" data-frame-id={frame.frameId}>
      <div
        className={`layer-row hf-frame-row${selected ? ' is-selected' : ''}${hovered ? ' is-hovered' : ''}`}
        style={{ paddingLeft: 8 }}
        data-layer-id={frame.frameId}
        onClick={() => api.getState().revealNode(frame.frameId)}
        onMouseEnter={() => api.getState().setHover(frame.frameId)}
        onMouseLeave={() => api.getState().setHover(null)}
        title={frame.entry.note ? `Catatan: ${frame.entry.note}` : undefined}
      >
        <span
          className={`layer-caret${hasChildren ? '' : ' is-empty'}`}
          data-testid="ready-frame-caret"
          onClick={(e) => {
            e.stopPropagation()
            if (hasChildren) toggle(frame.frameId)
          }}
        >
          {hasChildren ? (open ? '▾' : '▸') : ''}
        </span>
        <span className={`layer-icon type-${node.type}`}>{TYPE_ICON[node.type] ?? '·'}</span>
        <span className="layer-name" title={frame.name}>{frame.name}</span>
        <HandoffBadge status={frame.entry.status} change={change} changeCompact />
        {frame.entry.status === 'ready' && (
          <button
            type="button"
            className="hf-done"
            data-testid="ready-frame-complete"
            title="Tandai selesai dikerjakan"
            aria-label="Tandai selesai dikerjakan"
            onClick={(e) => {
              e.stopPropagation()
              api.getState().markCompleted(frame.frameId)
            }}
          >
            ✓
          </button>
        )}
      </div>
      {change === 'changed' && (
        <div className="hf-frame-changes" data-testid="ready-frame-changes">
          <span className="hf-changed-text">Ada perubahan sejak v{frame.entry.version}</span>
          <CompareButton frameId={frame.frameId} />
        </div>
      )}
      {open &&
        node.children!.map((cid) => {
          const c = getNode(doc, cid)
          return c ? <LayerRow key={cid} node={c} depth={1} expanded={expanded} toggle={toggle} onSelect={onSelect} /> : null
        })}
    </li>
  )
}

/** Dev Mode left panel: only frames handed off by design, grouped per page. */
export function ReadyFramesPanel() {
  const api = useStoreApi()
  const doc = useStore((s) => s.document)
  const frames = useStore(getReadyFrames)
  const showAll = useStore((s) => s.handoffShowAllLayers)
  const selection = useStore((s) => s.selection)
  const [expanded, setExpanded] = useState<Set<NodeId>>(new Set())
  const groups = useMemo(() => (doc ? groupByPage(doc, frames) : []), [doc, frames])

  // Reveal the selected layer inside its Ready frame.
  useEffect(() => {
    if (!doc || !selection.length || showAll) return
    const id = selection[selection.length - 1]
    const anc = ancestorsOf(doc, id).filter((a) => a.type !== 'page').map((a) => a.id)
    if (anc.length) setExpanded((prev) => (anc.every((a) => prev.has(a)) ? prev : new Set([...prev, ...anc])))
    const row = document.querySelector(`.hf-list [data-layer-id="${id}"]`)
    ;(row as HTMLElement | null)?.scrollIntoView?.({ block: 'nearest' })
  }, [doc, selection, showAll])

  if (!doc) return null
  const toggle = (id: NodeId) =>
    setExpanded((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  const selectChild = (id: NodeId, e: MouseEvent) => {
    const s = api.getState()
    const page = pageOf(doc, id)
    if (page != null && page !== s.currentPageId) s.setPage(page)
    s.select(id, { additive: e.shiftKey && page === s.currentPageId })
  }

  return (
    <div className="hf-panel" data-testid="ready-panel">
      <label className="hf-toggle">
        <input type="checkbox" checked={showAll} data-testid="ready-show-all" onChange={(e) => api.getState().setHandoffShowAllLayers(e.target.checked)} />
        Tampilkan semua layer
      </label>
      {showAll ? (
        <>
          <PagesList />
          <LayersTree />
        </>
      ) : !frames.length ? (
        <p className="panel-empty hf-empty" data-testid="ready-empty">{EMPTY_TEXT}</p>
      ) : (
        <div className="hf-list layers-tree" data-testid="ready-list">
          {groups.map((g) => (
            <div key={g.pageId} className="hf-group" data-page-id={g.pageId}>
              <div className="hf-group-title">{g.pageName}<span className="hf-count">{g.frames.length}</span></div>
              <ul>
                {g.frames.map((f) => <FrameRow key={f.frameId} frame={f} expanded={expanded} toggle={toggle} onSelect={selectChild} />)}
              </ul>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
