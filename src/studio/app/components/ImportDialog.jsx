import { useEffect, useRef, useState } from 'react'
import { api, uploadImport } from '../api.js'
import { baseName, bytes } from '../format.js'
import { Icon } from '../icons.jsx'
import Dialog from './Dialog.jsx'

const ACCEPT = /\.(fig|figcraft)$/i
const MAX = 50 * 1024 * 1024

/**
 * Imports the given files one after the other (POST files/import), with upload progress, then the
 * result: a link to the new file and, for a Figma .fig, the parts FigCraft could not read
 * (GET files/{id}/import-report).
 */
export default function ImportDialog({ files, onClose, onImported }) {
  const [items, setItems] = useState(() =>
    files.map((file, i) => ({
      key: `${i}-${file.name}`,
      file,
      phase: !ACCEPT.test(file.name) ? 'error' : file.size > MAX ? 'error' : 'waiting',
      error: !ACCEPT.test(file.name) ? 'Hanya file .fig atau .figcraft yang bisa diimpor.' : file.size > MAX ? 'Ukuran file melebihi batas 50 MB.' : null,
      loaded: 0,
    })),
  )
  const started = useRef(false)
  const update = (key, patch) => setItems(list => list.map(it => (it.key === key ? { ...it, ...patch } : it)))

  useEffect(() => {
    if (started.current) return
    started.current = true
    ;(async () => {
      for (const it of items) {
        if (it.phase !== 'waiting') continue
        update(it.key, { phase: 'upload' })
        try {
          const res = await uploadImport(it.file, {
            name: baseName(it.file.name),
            onProgress: p => update(it.key, { phase: p.phase, loaded: p.loaded }),
          })
          const { file, importReport } = res.data
          let warnings = importReport?.warnings ?? []
          if (importReport?.sourceFormat === 'fig') {
            try {
              const report = await api(`/files/${file.id}/import-report`)
              warnings = report.data?.[0]?.warnings ?? warnings
            } catch {
              /* the answer of the import already has them */
            }
          }
          update(it.key, { phase: 'done', result: file, format: importReport?.sourceFormat, warnings })
          onImported?.(file)
        } catch (e) {
          update(it.key, { phase: 'error', error: e.message })
        }
      }
    })()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const busy = items.some(it => ['waiting', 'upload', 'convert'].includes(it.phase))
  return (
    <Dialog title="Import file" onClose={onClose} width={560} footer={<><span aria-live="polite">{busy ? 'Mengimpor...' : 'Selesai.'}</span><button className="btn" type="button" onClick={onClose}>{busy ? 'Tutup, lanjut di latar' : 'Selesai'}</button></>}>
      <ul className="imports">
        {items.map(it => {
          const pct = it.file.size ? Math.min(100, Math.round((it.loaded / it.file.size) * 100)) : 100
          return (
            <li key={it.key} className={`imp-item ${it.phase}`}>
              <div className="imp-head">
                <span className="nm">{Icon.file()}<span>{it.file.name}</span></span>
                <span className="muted">{bytes(it.file.size)}</span>
              </div>
              {(it.phase === 'upload' || it.phase === 'waiting') && (
                <div className="progress">
                  <progress max="100" value={it.phase === 'waiting' ? 0 : pct} aria-label={`Unggah ${it.file.name}`} />
                  <span className="muted">{it.phase === 'waiting' ? 'Menunggu' : `Mengunggah ${pct}%`}</span>
                </div>
              )}
              {it.phase === 'convert' && (
                <div className="progress">
                  <progress aria-label={`Memproses ${it.file.name}`} />
                  <span className="muted">{/\.fig$/i.test(it.file.name) ? 'Mengonversi file Figma...' : 'Memeriksa file...'}</span>
                </div>
              )}
              {it.phase === 'error' && <p className="ferr" role="alert">Gagal: {it.error}</p>}
              {it.phase === 'done' && (
                <div className="imp-done">
                  <p className="ok-text">{Icon.check()} Diimpor sebagai <b>{it.result.name}</b>, versi {it.result.currentVersion?.no ?? 1}. <a className="link" href={`#/file/${it.result.id}`} onClick={onClose}>Buka file</a></p>
                  {it.format === 'fig' && (
                    <div className="report">
                      <h3>Laporan import</h3>
                      {it.warnings.length ? (
                        <>
                          <p className="muted">{it.warnings.length} bagian tidak terbaca sempurna oleh FigCraft:</p>
                          <ul>{it.warnings.map((w, i) => <li key={i}>{typeof w === 'string' ? w : w.text ?? JSON.stringify(w)}</li>)}</ul>
                        </>
                      ) : (
                        <p className="muted">Semua bagian file Figma terbaca. Tidak ada bagian yang hilang.</p>
                      )}
                    </div>
                  )}
                </div>
              )}
            </li>
          )
        })}
      </ul>
    </Dialog>
  )
}
