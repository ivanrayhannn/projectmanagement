import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { extractInspectData } from '../../inspect/properties'
import { CompareButton } from '../../handoff/ComparePanel'
import { handoffFrameOf } from '../../handoff/compare'
import { getNode } from '../../model/loader'
import { useStore, useStoreApi } from '../../store/react'
import { copyText } from './clipboard'
import { CopyContext, CopyValue } from './copy'
import { ColorFormatPicker } from './InspectTab'
import { getInspectTabs, subscribeInspectTabs } from './tabs'

const TYPE_LABEL: Record<string, string> = {
  frame: 'Frame', group: 'Group', rectangle: 'Rectangle', text: 'Teks', ellipse: 'Ellipse', vector: 'Vector',
  component: 'Komponen', componentSet: 'Component set', instance: 'Instance', line: 'Line', polygon: 'Polygon', star: 'Star',
}

interface Toast { id: number; ok: boolean; text: string }

/** Dev Mode right panel: header + tabs (Inspect, Code...). */
export function InspectPanel() {
  const api = useStoreApi()
  const doc = useStore((s) => s.document)
  const selection = useStore((s) => s.selection)
  const activeTab = useStore((s) => s.inspectTab)
  const tabs = useSyncExternalStore(subscribeInspectTabs, getInspectTabs)
  const handoffFrame = useStore((s) => handoffFrameOf(s, s.selection[0]))
  const [toast, setToast] = useState<Toast | null>(null)
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)

  const copy = useCallback((text: string) => {
    void copyText(text).then((ok) => {
      clearTimeout(timer.current)
      setToast({ id: Date.now(), ok, text })
      timer.current = setTimeout(() => setToast(null), 1600)
    })
  }, [])
  useEffect(() => () => clearTimeout(timer.current), [])

  const node = doc ? getNode(doc, selection[0]) : undefined
  const data = useMemo(() => (doc && node ? extractInspectData(node, doc) : null), [doc, node])

  if (!doc) return null
  if (!node || !data) {
    return <p className="panel-empty" data-testid="inspect-empty">Pilih layer untuk inspeksi</p>
  }
  const tab = tabs.find((t) => t.id === activeTab) ?? tabs[0]
  const Tab = tab?.component

  return (
    <CopyContext.Provider value={copy}>
      <div className="inspect-panel" data-testid="inspect-panel" data-node-id={node.id}>
        <header className="ip-header">
          <div className="ip-title-row">
            <CopyValue text={node.name} className="ip-layer-name" />
            <span className={`ip-type-badge type-${node.type}`} data-testid="inspect-type">{TYPE_LABEL[node.type] ?? node.type}</span>
          </div>
          {handoffFrame != null && <CompareButton frameId={handoffFrame} className="ip-compare" label="Compare perubahan" />}
          {selection.length > 1 && (
            <p className="ip-multi" data-testid="inspect-multi">{selection.length} layer dipilih, menampilkan yang pertama</p>
          )}
        </header>
        <div className="ip-tabbar">
          <div className="ip-tabs" role="tablist">
            {tabs.map((t) => (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={t === tab}
                className={t === tab ? 'is-active' : ''}
                data-tab={t.id}
                onClick={() => api.getState().setInspectTab(t.id)}
              >
                {t.label}
              </button>
            ))}
          </div>
          <ColorFormatPicker />
        </div>
        <div className="ip-body" role="tabpanel">{Tab && <Tab node={node} doc={doc} data={data} />}</div>
        <div className="ip-toast-wrap" aria-live="polite">
          {toast && (
            <div key={toast.id} className={`ip-toast${toast.ok ? '' : ' is-error'}`} data-testid="copy-toast">
              {toast.ok ? 'Disalin' : 'Gagal menyalin'}
              {toast.ok && <span className="ip-toast-value">{toast.text.length > 40 ? `${toast.text.slice(0, 40)}…` : toast.text}</span>}
            </div>
          )}
        </div>
      </div>
    </CopyContext.Provider>
  )
}
