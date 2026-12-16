import { useEffect, useSyncExternalStore } from 'react'
import { Canvas } from '../canvas/Canvas'
import { ComparePanel } from '../handoff/ComparePanel'
import { useStore, useStoreApi } from '../store/react'
import './builtinPanels'
import { getPanels, panelsFor, subscribePanels } from './panels'
import { useShortcuts } from './shortcuts'
import { StorageWarning } from './StorageWarning'
import { Toolbar } from './Toolbar'

function SidePanel({ side }: { side: 'left' | 'right' }) {
  const devMode = useStore((s) => s.devMode)
  const all = useSyncExternalStore(subscribePanels, getPanels)
  const list = panelsFor(all, side, devMode)
  return (
    <aside className={`panel panel-${side}`} data-testid={`panel-${side}`}>
      {list.map((p) => (
        <section key={p.id} className={`panel-section panel-${p.id}`}>
          <h2 className="panel-title">{p.title}</h2>
          <div className="panel-body"><p.component /></div>
        </section>
      ))}
    </aside>
  )
}

export function App() {
  const store = useStoreApi()
  const devMode = useStore((s) => s.devMode)
  const loadError = useStore((s) => s.loadError)
  const hasDoc = useStore((s) => !!s.document)
  useShortcuts(store)

  useEffect(() => {
    document.documentElement.dataset.mode = devMode ? 'dev' : 'design'
  }, [devMode])

  return (
    <div className={`app mode-${devMode ? 'dev' : 'design'}`} data-testid="app" data-mode={devMode ? 'dev' : 'design'}>
      <Toolbar />
      <div className="workspace">
        <SidePanel side="left" />
        <main className="canvas-wrap">
          <Canvas />
          <ComparePanel />
          {!hasDoc && !loadError && <div className="canvas-message">Memuat dokumen…</div>}
          {loadError && <div className="canvas-message is-error" role="alert">{loadError}</div>}
        </main>
        <SidePanel side="right" />
      </div>
      <StorageWarning />
    </div>
  )
}
