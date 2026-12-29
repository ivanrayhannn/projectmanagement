import { useEffect, useRef, useState } from 'react'
import { api } from '../api.js'
import { relative } from '../format.js'
import { Icon } from '../icons.jsx'

function origin(v) {
  if (v.origin === 'import') return <span className="src-import">{v.note ? v.note.replace(/^Diimpor dari /, 'Import ') : 'Import'}</span>
  if (v.origin === 'restore') {
    const from = v.note?.match(/versi (\d+)/)?.[1]
    return <span className="src-restore">{from ? `Pulihkan dari v${from}` : 'Pulihkan'}</span>
  }
  if (v.note) return <span className="src-save">{v.note}</span>
  return <span className="src-save">Simpan</span>
}

/** Version history of a file: who saved each version and when; restore or view an older one. */
export default function VersionsPanel({ fileId, canEdit, reloadKey, openedVersion, onClose, onRestore, onView }) {
  const [versions, setVersions] = useState(null)
  const [error, setError] = useState(null)
  const [busy, setBusy] = useState(null)
  const heading = useRef(null)

  useEffect(() => {
    heading.current?.focus()
  }, [])
  useEffect(() => {
    let live = true
    api(`/files/${fileId}/versions`)
      .then(r => live && setVersions(r.data))
      .catch(e => live && setError(e.message))
    return () => {
      live = false
    }
  }, [fileId, reloadKey])

  const next = versions?.length ? Math.max(...versions.map(v => v.no)) + 1 : null
  return (
    <aside className="panel" id="ver" aria-labelledby="verH" onKeyDown={e => e.key === 'Escape' && onClose()}>
      <div className="ph2">
        <h2 id="verH" tabIndex={-1} ref={heading}>Riwayat versi</h2>
        <button className="x" type="button" aria-label="Tutup riwayat versi" onClick={onClose}>{Icon.close()}</button>
      </div>
      {error && <p className="ferr pad" role="alert">{error}</p>}
      {!versions && !error && <p className="muted pad" role="status">Memuat versi...</p>}
      {versions && (
        <ol className="vl" reversed>
          {versions.map(v => (
            <li key={v.no} className={`v ${v.isCurrent ? 'cur' : ''}`}>
              <span className="vn">v{v.no}</span>
              <span className="vw">{v.createdBy.name}</span>
              <span className="vt">{relative(v.createdAt, { capital: true, withTime: true })} · {origin(v)}</span>
              {v.isCurrent ? (
                <span className="vt">{openedVersion === v.no ? 'Versi yang terbuka sekarang' : 'Versi terkini'}</span>
              ) : (
                <span className="va">
                  {canEdit && (
                    <button
                      className="btn"
                      type="button"
                      disabled={busy !== null}
                      aria-label={`Pulihkan versi ${v.no}`}
                      onClick={async () => {
                        setBusy(v.no)
                        try {
                          await onRestore(v.no)
                        } catch (e) {
                          setError(e.message)
                        } finally {
                          setBusy(null)
                        }
                      }}
                    >
                      {busy === v.no ? 'Memulihkan...' : 'Pulihkan versi ini'}
                    </button>
                  )}
                  <button className="btn ghost" type="button" aria-label={`Lihat versi ${v.no}`} onClick={() => onView(v.no)}>Lihat</button>
                </span>
              )}
            </li>
          ))}
        </ol>
      )}
      {canEdit && next && <p className="pnote">Memulihkan tidak menghapus apa pun: versi lama disalin menjadi versi {next}.</p>}
      {!canEdit && <p className="pnote">Anda viewer: bisa melihat versi lama, tetapi tidak memulihkannya.</p>}
    </aside>
  )
}
