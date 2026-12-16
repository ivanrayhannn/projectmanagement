import { useMemo, useState } from 'react'
import { exportNodeSvg } from '../../export/svg'
import { planExportFiles, type ExportFormat, type ExportSetting } from '../../export/zip'
import { runExport } from '../../export/run'
import { getNode } from '../../model/loader'
import type { FigNode } from '../../model/types'
import { useStore } from '../../store/react'

const SCALES = [1, 2, 3]
const DEFAULT_SETTINGS: ExportSetting[] = [{ format: 'png', scales: [1] }]
const MAX_THUMBS = 4

// Export settings per selection, kept for the session (the document is never changed). A selection
// without its own settings starts from the last edited ones.
const settingsBySelection = new Map<string, ExportSetting[]>()
let lastSettings = DEFAULT_SETTINGS

function Thumb({ node, doc }: { node: FigNode; doc: Parameters<typeof exportNodeSvg>[1] }) {
  const svg = useMemo(() => {
    try {
      return exportNodeSvg(node.id, doc).svg
    } catch {
      return ''
    }
  }, [node, doc])
  return (
    <figure className="ex-thumb" data-testid="export-thumb" title={node.name}>
      <div className="ex-thumb-img" dangerouslySetInnerHTML={{ __html: svg }} />
      <figcaption>{node.name}</figcaption>
    </figure>
  )
}

/**
 * Export section: format/scale rows (like Figma), thumbnail preview and one button. One file is
 * downloaded as is; several (multi-selection, several scales or formats) as one ZIP.
 * Used as the "Export" tab of the Dev Mode Inspect panel and as a panel in design mode.
 */
export function ExportPanel() {
  const doc = useStore((s) => s.document)
  const selection = useStore((s) => s.selection)
  const key = selection.join(',')
  const [, force] = useState(0)
  const [busy, setBusy] = useState(false)
  const [status, setStatus] = useState<{ ok: boolean; text: string } | null>(null)
  const settings = settingsBySelection.get(key) ?? lastSettings
  const setSettings = (next: ExportSetting[]) => {
    settingsBySelection.set(key, next)
    lastSettings = next
    force((x) => x + 1)
  }

  const nodes = useMemo(() => (doc ? selection.map((id) => getNode(doc, id)).filter((n): n is FigNode => !!n) : []), [doc, selection])
  const files = useMemo(() => planExportFiles(nodes, settings), [nodes, settings])

  if (!doc) return null
  if (!nodes.length) return <p className="panel-empty" data-testid="export-empty">Pilih layer untuk diekspor</p>

  const update = (i: number, patch: Partial<ExportSetting>) => setSettings(settings.map((s, j) => (j === i ? { ...s, ...patch } : s)))
  const toggleScale = (i: number, scale: number) => {
    const cur = settings[i].scales
    const next = cur.includes(scale) ? cur.filter((x) => x !== scale) : [...cur, scale].sort((a, b) => a - b)
    update(i, { scales: next })
  }
  const addRow = () => {
    const used = new Set(settings.flatMap((s) => (s.format === 'png' ? s.scales : [])))
    const scale = SCALES.find((x) => !used.has(x)) ?? 1
    setSettings([...settings, { format: 'png', scales: [scale] }])
  }
  const removeRow = (i: number) => setSettings(settings.filter((_, j) => j !== i))

  const label = nodes.length === 1 ? nodes[0].name : `${nodes.length} layer`
  const onExport = async () => {
    setBusy(true)
    setStatus(null)
    try {
      const out = await runExport(doc, nodes.map((n) => n.id), settings)
      const fontNote = out.missingFonts.length ? ` · font tidak di-embed: ${out.missingFonts.join(', ')}` : ''
      setStatus({ ok: true, text: `Diunduh: ${out.fileName}${fontNote}` })
    } catch (e) {
      setStatus({ ok: false, text: e instanceof Error ? e.message : String(e) })
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="export-panel" data-testid="export-panel">
      <div className="ex-head">
        <span className="ip-section-title">Pengaturan ekspor</span>
        <button type="button" className="ex-add" data-testid="export-add" onClick={addRow} title="Tambah pengaturan ekspor" aria-label="Tambah pengaturan ekspor">+</button>
      </div>
      {settings.length === 0 && <p className="ip-note">Tambahkan pengaturan dengan tombol +.</p>}
      <ul className="ex-rows">
        {settings.map((s, i) => (
          <li key={i} className="ex-row" data-testid="export-row">
            <select
              aria-label="Format"
              data-testid="export-format"
              value={s.format}
              onChange={(e) => update(i, { format: e.target.value as ExportFormat, scales: s.scales.length ? s.scales : [1] })}
            >
              <option value="png">PNG</option>
              <option value="svg">SVG</option>
            </select>
            <div className="ex-scales" role="group" aria-label="Skala">
              {SCALES.map((sc) => (
                <label key={sc} className={`ex-scale${s.format === 'svg' ? ' is-disabled' : ''}`}>
                  <input
                    type="checkbox"
                    data-testid={`export-scale-${sc}`}
                    disabled={s.format === 'svg'}
                    checked={s.format !== 'svg' && s.scales.includes(sc)}
                    onChange={() => toggleScale(i, sc)}
                  />
                  {sc}x
                </label>
              ))}
            </div>
            <button type="button" className="ex-remove" data-testid="export-remove" onClick={() => removeRow(i)} title="Hapus pengaturan" aria-label="Hapus pengaturan">−</button>
          </li>
        ))}
      </ul>
      <div className="ex-thumbs">
        {nodes.slice(0, MAX_THUMBS).map((n) => <Thumb key={n.id} node={n} doc={doc} />)}
        {nodes.length > MAX_THUMBS && <span className="ip-note">+{nodes.length - MAX_THUMBS} lainnya</span>}
      </div>
      <button type="button" className="ex-go" data-testid="export-go" disabled={busy || !files.length} onClick={onExport}>
        {busy ? 'Mengekspor…' : `Ekspor ${label}`}
      </button>
      <p className="ip-note ex-files" data-testid="export-files">
        {files.length === 0 ? 'Tidak ada file' : files.length === 1 ? files[0].fileName : `${files.length} file dalam ZIP: ${files.map((f) => f.fileName).join(', ')}`}
      </p>
      {status && (
        <p className={`ex-status${status.ok ? '' : ' is-error'}`} role={status.ok ? 'status' : 'alert'} data-testid="export-status">{status.text}</p>
      )}
    </div>
  )
}

export function ExportTab() {
  return <ExportPanel />
}
