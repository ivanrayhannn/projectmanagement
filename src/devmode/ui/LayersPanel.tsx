import { useEffect, useState, type MouseEvent } from 'react'
import { ancestorsOf, getNode } from '../model/loader'
import type { FigNode, NodeId } from '../model/types'
import { useStore, useStoreApi } from '../store/react'
import { HandoffBadge } from '../handoff/HandoffBadge'
import { getFrameChangeState } from '../handoff/selectors'

export const TYPE_ICON: Record<string, string> = {
  frame: '#', component: '◆', componentSet: '◇', instance: '◈', text: 'T', rectangle: '▭',
  ellipse: '○', vector: '✎', group: '▣', page: '▤',
}

export function PagesList() {
  const api = useStoreApi()
  const doc = useStore((s) => s.document)
  const current = useStore((s) => s.currentPageId)
  if (!doc) return null
  return (
    <ul className="pages-list" data-testid="pages-list">
      {doc.pages.map((pid) => {
        const p = getNode(doc, pid)
        return (
          <li key={pid}>
            <button className={pid === current ? 'is-active' : ''} onClick={() => api.getState().setPage(pid)}>
              {p?.name ?? `Page ${pid}`}
            </button>
          </li>
        )
      })}
    </ul>
  )
}

export interface LayerRowProps {
  node: FigNode
  depth: number
  expanded: Set<NodeId>
  toggle: (id: NodeId) => void
  /** Replaces the default click (select). Used by the Dev Mode Ready list to reveal across pages. */
  onSelect?: (id: NodeId, e: MouseEvent) => void
}

export function LayerRow({ node, depth, expanded, toggle, onSelect }: LayerRowProps) {
  const api = useStoreApi()
  const doc = useStore((s) => s.document)!
  const selected = useStore((s) => s.selection.includes(node.id))
  const hovered = useStore((s) => s.hoverId === node.id)
  const handoff = useStore((s) => s.handoff[String(node.id)])
  const change = useStore((s) => (s.handoff[String(node.id)] ? getFrameChangeState(s, node.id) : 'unknown'))
  const hasChildren = !!node.children?.length
  const open = expanded.has(node.id)
  return (
    <>
      <div
        className={`layer-row${selected ? ' is-selected' : ''}${hovered ? ' is-hovered' : ''}`}
        style={{ paddingLeft: 8 + depth * 14 }}
        data-layer-id={node.id}
        onClick={(e) => (onSelect ? onSelect(node.id, e) : api.getState().select(node.id, { additive: e.shiftKey }))}
        onMouseEnter={() => api.getState().setHover(node.id)}
        onMouseLeave={() => api.getState().setHover(null)}
      >
        <span
          className={`layer-caret${hasChildren ? '' : ' is-empty'}`}
          onClick={(e) => {
            e.stopPropagation()
            if (hasChildren) toggle(node.id)
          }}
        >
          {hasChildren ? (open ? '▾' : '▸') : ''}
        </span>
        <span className={`layer-icon type-${node.type}`}>{TYPE_ICON[node.type] ?? '·'}</span>
        <span className="layer-name">{node.name}</span>
        {handoff && <HandoffBadge status={handoff.status} change={change} compact />}
      </div>
      {open &&
        node.children!.map((cid) => {
          const c = getNode(doc, cid)
          return c ? <LayerRow key={cid} node={c} depth={depth + 1} expanded={expanded} toggle={toggle} onSelect={onSelect} /> : null
        })}
    </>
  )
}

export function LayersTree() {
  const doc = useStore((s) => s.document)
  const pageId = useStore((s) => s.currentPageId)
  const selection = useStore((s) => s.selection)
  const [expanded, setExpanded] = useState<Set<NodeId>>(new Set())

  // Reveal the selected layer in the tree.
  useEffect(() => {
    if (!doc || !selection.length) return
    const anc = ancestorsOf(doc, selection[selection.length - 1]).map((a) => a.id)
    setExpanded((prev) => (anc.every((a) => prev.has(a)) ? prev : new Set([...prev, ...anc])))
    const row = document.querySelector(`[data-layer-id="${selection[selection.length - 1]}"]`)
    ;(row as HTMLElement | null)?.scrollIntoView?.({ block: 'nearest' })
  }, [doc, selection])

  if (!doc || pageId == null) return null
  const page = getNode(doc, pageId)
  const toggle = (id: NodeId) =>
    setExpanded((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  return (
    <div className="layers-tree" data-testid="layers-tree">
      {(page?.children ?? []).map((cid) => {
        const n = getNode(doc, cid)
        return n ? <LayerRow key={cid} node={n} depth={0} expanded={expanded} toggle={toggle} /> : null
      })}
    </div>
  )
}
