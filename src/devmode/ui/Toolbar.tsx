import { useRef } from 'react'
import { loadFigcraftFromFile } from '../model/loader'
import { isEmptyEdits } from '../model/edits'
import { useStore, useStoreApi } from '../store/react'

export function Toolbar() {
  const api = useStoreApi()
  const fileName = useStore((s) => s.file?.fileName)
  const docName = useStore((s) => s.document?.name)
  const devMode = useStore((s) => s.devMode)
  const zoom = useStore((s) => s.viewport.zoom)
  const canUndo = useStore((s) => !s.devMode && s.undoStack.length > 0)
  const canRedo = useStore((s) => !s.devMode && s.redoStack.length > 0)
  const hasEdits = useStore((s) => !isEmptyEdits(s.edits))
  const showAnnotations = useStore((s) => s.showAnnotations)
  const annotationCount = useStore((s) => s.annotations.length)
  const inputRef = useRef<HTMLInputElement>(null)

  const onFile = async (f: File | undefined) => {
    if (!f) return
    try {
      api.getState().loadFile(await loadFigcraftFromFile(f))
    } catch (err) {
      api.getState().setLoadError(err instanceof Error ? err.message : String(err))
    }
  }

  return (
    <header className="toolbar" data-testid="toolbar">
      <div className="toolbar-group">
        <span className="brand">FigCraft</span>
        <span className="doc-name" title={fileName}>{docName ?? 'Tanpa dokumen'}</span>
        {hasEdits && <span className="edited-dot" title="Ada edit lokal (disimpan di browser)">diedit</span>}
      </div>
      <div className="toolbar-group">
        <button onClick={() => inputRef.current?.click()} data-testid="open-file">Buka file .figcraft</button>
        <input
          ref={inputRef}
          type="file"
          accept=".figcraft,.json"
          hidden
          data-testid="file-input"
          onChange={(e) => {
            onFile(e.target.files?.[0])
            e.target.value = ''
          }}
        />
        <button disabled={!canUndo} onClick={() => api.getState().undo()} title="Undo (Ctrl+Z)">Undo</button>
        <button disabled={!canRedo} onClick={() => api.getState().redo()} title="Redo (Ctrl+Shift+Z)">Redo</button>
        <button disabled={devMode || !hasEdits} onClick={() => api.getState().resetEdits()} title="Buang semua edit lokal">Reset edit</button>
      </div>
      <div className="toolbar-group">
        <span className="zoom-level" data-testid="zoom-level">{Math.round(zoom * 100)}%</span>
        <button onClick={() => api.getState().zoomToFit()} title="Zoom to fit (Shift+1)" data-testid="zoom-fit">Fit</button>
        <button
          className={`ann-toggle${showAnnotations ? ' is-on' : ''}`}
          aria-pressed={showAnnotations}
          data-testid="annotations-toggle"
          onClick={() => api.getState().setShowAnnotations(!showAnnotations)}
          title={showAnnotations ? 'Sembunyikan pin anotasi di kanvas' : 'Tampilkan pin anotasi di kanvas'}
        >
          Anotasi{annotationCount ? ` (${annotationCount})` : ''}
        </button>
        {devMode && <span className="badge" data-testid="devmode-badge">Dev Mode</span>}
        <button
          className={`mode-toggle${devMode ? ' is-on' : ''}`}
          aria-pressed={devMode}
          data-testid="devmode-toggle"
          onClick={() => api.getState().toggleDevMode()}
          title="Toggle Dev Mode (Shift+D)"
        >
          <span className="mode-toggle-track"><span className="mode-toggle-thumb" /></span>
          Dev Mode
        </button>
      </div>
    </header>
  )
}
