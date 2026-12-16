import { useMemo } from 'react'
import { getNode, pageOf } from '../model/loader'
import { useStore, useStoreApi } from '../store/react'
import { snippet } from './format'
import { annotationNumbers, annotationTargetExists, categoryOf, filterAnnotations, sortAnnotations, type AnnotationFilter } from './model'

const FILTERS: { id: AnnotationFilter; label: string }[] = [
  { id: 'all', label: 'Semua' },
  { id: 'selected', label: 'Elemen terpilih' },
  { id: 'open', label: 'Belum selesai' },
]

/** Annotation list (both modes): add for the selected element, filter, click to jump to the element. */
export function AnnotationsPanel() {
  const api = useStoreApi()
  const doc = useStore((s) => s.document)
  const list = useStore((s) => s.annotations)
  const selection = useStore((s) => s.selection)
  const filter = useStore((s) => s.annotationFilter)
  const focusId = useStore((s) => s.annotationFocusId)
  const currentPage = useStore((s) => s.currentPageId)
  const nums = useMemo(() => annotationNumbers(list), [list])
  const sorted = useMemo(() => sortAnnotations(list), [list])
  const shown = filterAnnotations(sorted, filter, selection)
  if (!doc) return null

  const sel = selection.length === 1 ? getNode(doc, selection[0]) : undefined
  const canAdd = !!sel && sel.type !== 'page'
  const openCount = list.filter((a) => !a.resolved).length

  return (
    <div className="ann-panel" data-testid="annotations-panel">
      <div className="ann-panel-top">
        <button
          type="button"
          className="ann-add"
          disabled={!canAdd}
          data-testid="annotation-add"
          title={canAdd ? `Tambah anotasi ke “${sel!.name}” (Shift+N)` : 'Pilih satu elemen dulu (Shift+N)'}
          onClick={() => api.getState().startAnnotationDraft()}
        >
          + Tambah anotasi
        </button>
        <span className="ann-count" data-testid="annotation-count">{openCount} terbuka</span>
      </div>
      <div className="ann-filters" role="tablist" aria-label="Filter anotasi">
        {FILTERS.map((f) => (
          <button
            key={f.id}
            type="button"
            role="tab"
            aria-selected={filter === f.id}
            className={filter === f.id ? 'is-on' : ''}
            data-testid="annotation-filter"
            data-filter={f.id}
            onClick={() => api.getState().setAnnotationFilter(f.id)}
          >
            {f.label}
          </button>
        ))}
      </div>
      {!list.length ? (
        <p className="panel-empty ann-empty">Belum ada anotasi. Pilih elemen, lalu klik Tambah anotasi atau tekan Shift+N.</p>
      ) : !shown.length ? (
        <p className="panel-empty ann-empty">Tidak ada anotasi untuk filter ini.</p>
      ) : (
        <ul className="ann-list">
          {shown.map((a) => {
            const exists = annotationTargetExists(doc, a)
            const cat = categoryOf(a)
            const node = exists ? getNode(doc, a.nodeId) : undefined
            const page = exists ? pageOf(doc, a.nodeId) : undefined
            const pageName = page != null && page !== currentPage ? getNode(doc, page)?.name : undefined
            return (
              <li key={a.id}>
                <button
                  type="button"
                  className={`ann-item${a.resolved ? ' is-resolved' : ''}${exists ? '' : ' is-missing'}${a.id === focusId ? ' is-focus' : ''}`}
                  data-testid="annotation-item"
                  data-annotation-id={a.id}
                  data-number={nums.get(a.id)}
                  data-missing={exists ? undefined : ''}
                  onClick={() => api.getState().revealAnnotation(a.id)}
                  onMouseEnter={() => exists && api.getState().setAnnotationHover(a.id)}
                  onMouseLeave={() => api.getState().setAnnotationHover(null)}
                  title={exists ? 'Tampilkan elemen di kanvas' : 'Elemen sudah dihapus'}
                >
                  <span className="ann-num" style={{ ['--cat' as string]: cat.color }}>{nums.get(a.id)}</span>
                  <span className="ann-item-body">
                    <span className="ann-item-row">
                      <span className="ann-item-name">{node ? node.name : 'Elemen tidak ditemukan'}</span>
                      <span className="ann-item-cat" style={{ color: cat.color }}>{cat.label}</span>
                    </span>
                    <span className="ann-item-text">{snippet(a.text)}</span>
                    {(pageName || a.resolved) && (
                      <span className="ann-item-meta">
                        {a.resolved && <span className="ann-resolved-badge">Selesai</span>}
                        {pageName && <span>Page: {pageName}</span>}
                      </span>
                    )}
                  </span>
                </button>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}
