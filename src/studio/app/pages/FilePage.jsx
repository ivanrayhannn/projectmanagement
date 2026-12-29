import { useCallback, useEffect, useRef, useState } from 'react'
import { createFigcraftHost } from '../../figcraftHost.js'
import { api } from '../api.js'
import { useAuth } from '../auth.jsx'
import NameDialog from '../components/NameDialog.jsx'
import ShareDialog from '../components/ShareDialog.jsx'
import { useToast } from '../components/Toast.jsx'
import VersionsPanel from '../components/VersionsPanel.jsx'
import { time } from '../format.js'
import { Icon } from '../icons.jsx'

const FIGPULU_NOTE = 'Figpulu belum bisa membuka file dari database Studio. Fitur ini menyusul; sementara gunakan Unduh.'

/** The save state in the file bar, from the FigCraft bridge events. */
function SaveStatus({ status, onRetry, onReload }) {
  if (!status) return <span className="status" role="status" />
  switch (status.kind) {
    case 'loading':
      return <span className="status busy" role="status">{Icon.spinner()}{status.text ?? 'Membuka editor...'}</span>
    case 'saving':
      return <span className="status busy" role="status">{Icon.spinner()}Menyimpan...</span>
    case 'dirty':
      return <span className="status" role="status">Ada perubahan yang belum disimpan</span>
    case 'fail':
      return (
        <span className="status fail" role="status">
          <span>{status.text ?? 'Gagal menyimpan'}, </span>
          <button type="button" onClick={onRetry}>coba lagi</button>
        </span>
      )
    case 'error':
      return <span className="status fail" role="status">{status.text}</span>
    case 'conflict':
      return (
        <span className="status warn" role="status">
          <span>Ada versi lebih baru oleh {status.by}</span>
          <button type="button" onClick={onReload}>Muat versi terbaru</button>
        </span>
      )
    default:
      return <span className="status ok" role="status">{Icon.check()}Tersimpan versi {status.version}{status.at ? `, ${time(status.at)}` : ''}</span>
  }
}

/** Downloads bytes the editor exported (PNG, SVG, PDF, .fig) under their name. */
function saveBlob(name, bytes) {
  const url = URL.createObjectURL(new Blob([bytes]))
  const a = document.createElement('a')
  a.href = url
  a.download = name || 'ekspor'
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 5000)
}

/** A design file open in FigCraft (iframe), with save status, versions, sharing and download. */
export default function FilePage({ fileId }) {
  const { user } = useAuth()
  const toast = useToast()
  const [meta, setMeta] = useState(null)
  const [loadError, setLoadError] = useState(null)
  const [status, setStatus] = useState({ kind: 'loading' })
  const [notice, setNotice] = useState(null)
  const [panel, setPanel] = useState(false)
  const [share, setShare] = useState(false)
  const [duplicate, setDuplicate] = useState(false)
  const [versionsKey, setVersionsKey] = useState(0)
  const [openedVersion, setOpenedVersion] = useState(null)
  const frame = useRef(null)
  const host = useRef(null)
  const statusRef = useRef(status)
  statusRef.current = status
  const metaRef = useRef(meta)
  metaRef.current = meta

  const loadMeta = useCallback(async () => {
    const { data } = await api(`/files/${fileId}`)
    setMeta(data)
    return data
  }, [fileId])

  useEffect(() => {
    let live = true
    setMeta(null)
    setLoadError(null)
    loadMeta().catch(e => live && e.status !== 401 && setLoadError(e.message))
    return () => {
      live = false
    }
  }, [loadMeta])

  const ready = Boolean(meta)
  useEffect(() => {
    if (!ready || !frame.current) return undefined
    const webgl = new URLSearchParams(window.location.search).has('webgl')
    const h = createFigcraftHost({ container: frame.current, author: user.name, webgl })
    host.current = h
    const off = [
      h.on('ready', () => setStatus({ kind: 'loading', text: 'Membuka file...' })),
      h.on('opened', d => {
        if (d.name.includes(' (versi ')) return
        setOpenedVersion(d.version)
        const cur = metaRef.current?.file.currentVersion
        setStatus({ kind: 'ok', version: d.version, at: cur?.no === d.version ? cur.createdAt : null })
      }),
      h.on('dirty', ({ dirty }) => {
        const s = statusRef.current
        if (dirty && s.kind === 'ok') setStatus({ ...s, kind: 'dirty' })
        if (!dirty && s.kind === 'dirty') setStatus({ ...s, kind: 'ok' })
      }),
      h.on('saving', () => setStatus(s => ({ ...s, kind: 'saving' }))),
      h.on('saved', d => {
        setOpenedVersion(d.version.no)
        setStatus({ kind: 'ok', version: d.version.no, at: d.version.createdAt })
        if (!d.confirmed) setNotice({ text: `Versi ${d.version.no} tersimpan, tetapi editor sempat menyerah menunggu. Tekan Ctrl+S sekali lagi agar editor menandainya tersimpan.` })
        setVersionsKey(k => k + 1)
        loadMeta().catch(() => {})
      }),
      h.on('conflict', d => setStatus({ kind: 'conflict', by: d.latest?.createdBy?.name ?? 'orang lain', latest: d.latest })),
      h.on('failed', d => {
        if (d.reason === 'read_only') {
          setNotice({ text: 'Anda hanya bisa melihat file ini. Perubahan di kanvas tidak disimpan; gunakan Duplikat untuk membuat salinan milik Anda.', duplicate: true })
          return
        }
        if (d.reason === 'unknown_document') {
          setNotice({ text: d.message, duplicate: Boolean(d.saveAs) })
          return
        }
        if (d.reason === 'app_timeout' || d.reason === 'app_failed' || (d.reason === 'not_found' && !d.id)) {
          setStatus({ kind: 'error', text: d.message })
          return
        }
        if (!d.id && d.reason !== 'not_confirmed') {
          setStatus({ kind: 'error', text: d.message })
          return
        }
        setStatus(s => ({ ...s, kind: 'fail', text: d.reason === 'unauthorized' ? 'Sesi berakhir, gagal menyimpan' : 'Gagal menyimpan', message: d.message }))
      }),
      h.on('export', d => saveBlob(d.name, d.bytes)),
    ]
    h.open(fileId).catch(() => setStatus({ kind: 'error', text: 'File tidak bisa dibuka di editor.' }))
    return () => {
      off.forEach(fn => fn())
      h.destroy()
      host.current = null
    }
  }, [ready, fileId, user.name])

  // Unsaved changes: ask before leaving the page.
  useEffect(() => {
    const warn = event => {
      if (host.current?.dirty && meta?.permissions.canEdit) {
        event.preventDefault()
        event.returnValue = ''
      }
    }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [meta])

  useEffect(() => {
    if (meta) document.title = `Studio · ${meta.file.name}`
  }, [meta])

  const retry = () => {
    if (host.current?.retrySave()) return
    setNotice({ text: 'Tekan Ctrl+S di editor untuk menyimpan ulang.' })
    host.current?.iframe?.focus()
  }
  const reloadLatest = async () => {
    setStatus({ kind: 'loading', text: 'Membuka versi terbaru...' })
    await loadMeta().catch(() => {})
    await host.current?.reloadLatest(fileId)
    setNotice({ text: 'Versi terbaru dibuka di tab baru FigCraft. Ulangi perubahan Anda di tab itu, lalu simpan.' })
  }

  if (loadError) {
    return (
      <main id="main" className="center-msg">
        <h1>File tidak bisa dibuka</h1>
        <p className="muted">{loadError}</p>
        <a className="btn" href="#/">{Icon.back()}Kembali ke Home</a>
      </main>
    )
  }

  const file = meta?.file
  const canEdit = meta?.permissions.canEdit
  const canManage = meta?.permissions.canManage
  const viewer = meta && !canEdit
  const ownerLine = file ? (file.myRole === 'owner' ? 'Milik Anda' : `Milik ${file.owner.name} · Anda ${file.myRole}`) : ''

  return (
    <div className={`filepage ${viewer ? 'viewer' : ''}`}>
      <header className="fbar">
        <a className="back" href="#/">{Icon.back()}<span className="lbl">Home</span></a>
        <span className="sep" aria-hidden="true" />
        <div className="fname">
          <h1>{file?.name ?? 'Memuat...'}</h1>
          <span>{ownerLine}</span>
        </div>
        {viewer && <span className="tag ro">{Icon.eye()}Hanya lihat</span>}
        {meta && !viewer && <SaveStatus status={status} onRetry={retry} onReload={reloadLatest} />}
        {viewer && status.kind === 'error' && <SaveStatus status={status} />}
        <span className="spacer" />
        <button className="btn ghost" type="button" aria-disabled="true" aria-describedby="figpuluNote" onClick={() => toast(FIGPULU_NOTE, 'info')}>
          {Icon.brand(14)}<span className="lbl">Buka di Figpulu</span>
        </button>
        <span className="sr" id="figpuluNote">{FIGPULU_NOTE}</span>
        <button className="btn ghost" type="button" onClick={() => setDuplicate(true)} disabled={!meta} aria-label="Duplikat">{Icon.copy()}<span className="lbl">Duplikat</span></button>
        <button className="btn ghost" type="button" aria-expanded={panel} aria-controls="ver" aria-label="Riwayat versi" onClick={() => setPanel(v => !v)}>{Icon.history()}<span className="lbl">Riwayat versi</span></button>
        <a className="btn ghost" href={`/api/studio/files/${fileId}/content`} download aria-label="Unduh .figcraft">{Icon.download()}<span className="lbl">Unduh</span></a>
        {canManage && <button className="btn pri" type="button" onClick={() => setShare(true)}>Bagikan</button>}
      </header>
      {notice && (
        <div className="notice" role="status">
          {Icon.alert(12)}
          <span>{notice.text}</span>
          {notice.duplicate && <button className="btn sm" type="button" onClick={() => setDuplicate(true)}>Duplikat</button>}
          <button className="x sm" type="button" aria-label="Tutup pesan" onClick={() => setNotice(null)}>{Icon.close(10)}</button>
        </div>
      )}
      <div className="work">
        <div className="frame" ref={frame} />
        {panel && meta && (
          <VersionsPanel
            fileId={fileId}
            canEdit={canEdit}
            reloadKey={versionsKey}
            openedVersion={openedVersion}
            onClose={() => setPanel(false)}
            onView={async no => {
              const opened = await host.current?.open(fileId, { version: no })
              if (opened) toast(`Versi ${no} dibuka di tab baru FigCraft, hanya untuk dilihat.`)
            }}
            onRestore={async no => {
              const { data } = await api(`/files/${fileId}/versions/${no}/restore`, { method: 'POST' })
              setVersionsKey(k => k + 1)
              await loadMeta()
              toast(`Versi ${no} dipulihkan menjadi versi ${data.version.no}.`)
              await host.current?.reloadLatest(fileId)
              setNotice({ text: `Versi ${data.version.no} (salinan versi ${no}) dibuka di tab baru FigCraft. Lanjutkan di tab itu.` })
            }}
          />
        )}
      </div>
      {share && meta && <ShareDialog file={file} onClose={() => setShare(false)} onChanged={() => loadMeta().catch(() => {})} />}
      {duplicate && meta && (
        <NameDialog
          title={`Duplikat ${file.name}`}
          initial={`Salinan ${file.name}`.slice(0, 200)}
          submitLabel="Buat salinan"
          hint="Salinan dibuat dari versi terkini yang tersimpan dan menjadi file milik Anda."
          onClose={() => setDuplicate(false)}
          onSubmit={async name => {
            const { data } = await api(`/files/${fileId}/duplicate`, { method: 'POST', body: { name } })
            setDuplicate(false)
            setNotice(null)
            toast(`Salinan ${data.file.name} dibuat.`)
            window.location.hash = `#/file/${data.file.id}`
          }}
        />
      )}
    </div>
  )
}
