import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { api } from '../api.js'
import { useAuth } from '../auth.jsx'
import FileCard from '../components/FileCard.jsx'
import ImportDialog from '../components/ImportDialog.jsx'
import NameDialog, { ConfirmDialog } from '../components/NameDialog.jsx'
import { useToast } from '../components/Toast.jsx'
import { Icon } from '../icons.jsx'

const TABS = [
  { id: 'mine', label: 'File saya', empty: 'Belum ada file. Buat file baru atau import file .fig atau .figcraft.' },
  { id: 'shared', label: 'Dibagikan ke saya', empty: 'Belum ada file yang dibagikan ke Anda.' },
  { id: 'trash', label: 'Sampah', empty: 'Sampah kosong. File yang dihapus muncul di sini dan bisa dipulihkan.' },
]

/** Home: the person's design files, files shared with them and their bin, as a thumbnail grid. */
export default function Home({ params }) {
  const { user } = useAuth()
  const toast = useToast()
  const tab = TABS.some(t => t.id === params.get('tab')) ? params.get('tab') : 'mine'
  const [lists, setLists] = useState({})
  const [error, setError] = useState(null)
  const [query, setQuery] = useState('')
  const [sort, setSort] = useState('updated')
  const [dialog, setDialog] = useState(null)
  const [dragging, setDragging] = useState(false)
  const fileInput = useRef(null)
  const tabRefs = useRef({})

  const load = useCallback(async () => {
    try {
      const [mine, shared, trash] = await Promise.all(['mine', 'shared', 'trash'].map(scope => api(`/files?scope=${scope}`)))
      setLists({ mine: mine.data, shared: shared.data, trash: trash.data })
      setError(null)
    } catch (e) {
      if (e.status !== 401) setError(e.message)
    }
  }, [])
  useEffect(() => {
    load()
  }, [load])

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase()
    const list = (lists[tab] ?? []).filter(f => !q || f.name.toLowerCase().includes(q))
    return sort === 'name' ? [...list].sort((a, b) => a.name.localeCompare(b.name, 'id')) : list
  }, [lists, tab, query, sort])

  const selectTab = id => {
    window.history.replaceState(null, '', id === 'mine' ? '#/' : `#/?tab=${id}`)
    window.dispatchEvent(new Event('dx:hash-params'))
  }
  const onTabKey = event => {
    const at = TABS.findIndex(t => t.id === tab)
    let next = null
    if (event.key === 'ArrowRight') next = TABS[(at + 1) % TABS.length]
    if (event.key === 'ArrowLeft') next = TABS[(at - 1 + TABS.length) % TABS.length]
    if (event.key === 'Home') next = TABS[0]
    if (event.key === 'End') next = TABS[TABS.length - 1]
    if (next) {
      event.preventDefault()
      selectTab(next.id)
      tabRefs.current[next.id]?.focus()
    }
  }

  const startImport = files => {
    const list = [...files]
    if (list.length) setDialog({ kind: 'import', files: list })
  }

  const actions = {
    rename: file => setDialog({ kind: 'rename', file }),
    duplicate: file => setDialog({ kind: 'duplicate', file }),
    remove: file => setDialog({ kind: 'remove', file }),
    restore: async file => {
      try {
        await api(`/files/${file.id}/restore`, { method: 'POST' })
        toast(`${file.name} dipulihkan ke File saya.`)
        load()
      } catch (e) {
        toast(e.message, 'fail')
      }
    },
  }

  const onDrop = event => {
    event.preventDefault()
    setDragging(false)
    startImport(event.dataTransfer.files)
  }

  return (
    <main
      id="main"
      className={`home ${dragging ? 'dragging' : ''}`}
      onDragOver={e => {
        if ([...e.dataTransfer.types].includes('Files')) {
          e.preventDefault()
          setDragging(true)
        }
      }}
      onDragLeave={e => {
        if (!e.currentTarget.contains(e.relatedTarget)) setDragging(false)
      }}
      onDrop={onDrop}
    >
      <div className="head">
        <h1>File desain</h1>
        <div className="acts">
          <button className="btn" type="button" onClick={() => fileInput.current.click()}>{Icon.upload()}Import file</button>
          <input ref={fileInput} type="file" accept=".fig,.figcraft" multiple hidden onChange={e => { startImport(e.target.files); e.target.value = '' }} aria-label="Pilih file .fig atau .figcraft" />
          <button className="btn pri" type="button" onClick={() => setDialog({ kind: 'new' })}>{Icon.plus()}File baru</button>
        </div>
      </div>
      <div className="tools">
        <div className="tabs" role="tablist" aria-label="Pilih daftar file" onKeyDown={onTabKey}>
          {TABS.map(t => (
            <button
              key={t.id}
              ref={el => { tabRefs.current[t.id] = el }}
              role="tab"
              id={`tab-${t.id}`}
              aria-selected={tab === t.id}
              aria-controls="fileList"
              tabIndex={tab === t.id ? 0 : -1}
              type="button"
              onClick={() => selectTab(t.id)}
            >
              {t.label}
              <span className="c">{lists[t.id]?.length ?? ''}</span>
            </button>
          ))}
        </div>
        <label className="sr" htmlFor="q">Cari file</label>
        <input className="input" id="q" type="search" placeholder="Cari nama file" value={query} onChange={e => setQuery(e.target.value)} />
        <label className="sr" htmlFor="s">Urutkan</label>
        <select className="input sort" id="s" value={sort} onChange={e => setSort(e.target.value)}>
          <option value="updated">{tab === 'trash' ? 'Terakhir dihapus' : 'Terakhir diubah'}</option>
          <option value="name">Nama A sampai Z</option>
        </select>
      </div>

      {error && <div className="err" role="alert">{Icon.alert()}<span>{error} <button className="linkbtn" type="button" onClick={load}>Muat ulang</button></span></div>}
      <div id="fileList" role="tabpanel" aria-labelledby={`tab-${tab}`}>
        {!lists[tab] && !error && <p className="muted" role="status">Memuat file...</p>}
        {lists[tab] && !shown.length && <p className="empty">{query ? `Tidak ada file bernama "${query}".` : TABS.find(t => t.id === tab).empty}</p>}
        {shown.length > 0 && (
          <ul className="grid">
            {shown.map(file => <FileCard key={file.id} file={file} scope={tab} me={user} actions={actions} />)}
          </ul>
        )}
      </div>

      {tab !== 'trash' && <div className="drop">{Icon.upload(16)}Tarik file .fig atau .figcraft ke sini untuk mengimpornya sebagai file baru milik Anda.</div>}
      {dragging && <div className="dropzone" aria-hidden="true"><div>{Icon.upload(24)}Lepas untuk mengimpor file .fig atau .figcraft</div></div>}

      {dialog?.kind === 'import' && <ImportDialog files={dialog.files} onClose={() => { setDialog(null); load() }} onImported={() => load()} />}
      {dialog?.kind === 'new' && (
        <NameDialog
          title="File baru"
          initial="Tanpa judul"
          submitLabel="Buat file"
          hint="Nama ini juga menjadi judul tab di FigCraft."
          onClose={() => setDialog(null)}
          onSubmit={async name => {
            const { data } = await api('/files', { method: 'POST', body: { name } })
            setDialog(null)
            window.location.hash = `#/file/${data.file.id}`
          }}
        />
      )}
      {dialog?.kind === 'rename' && (
        <NameDialog
          title={`Ganti nama ${dialog.file.name}`}
          initial={dialog.file.name}
          submitLabel="Simpan nama"
          onClose={() => setDialog(null)}
          onSubmit={async name => {
            await api(`/files/${dialog.file.id}`, { method: 'PATCH', body: { name } })
            setDialog(null)
            toast(`Nama diganti menjadi ${name}.`)
            load()
          }}
        />
      )}
      {dialog?.kind === 'duplicate' && (
        <NameDialog
          title={`Duplikat ${dialog.file.name}`}
          initial={`Salinan ${dialog.file.name}`.slice(0, 200)}
          submitLabel="Buat salinan"
          hint="Salinan dibuat dari versi terkini dan menjadi file milik Anda."
          onClose={() => setDialog(null)}
          onSubmit={async name => {
            const { data } = await api(`/files/${dialog.file.id}/duplicate`, { method: 'POST', body: { name } })
            setDialog(null)
            toast(`Salinan ${data.file.name} dibuat di File saya.`)
            load()
          }}
        />
      )}
      {dialog?.kind === 'remove' && (
        <ConfirmDialog
          title={`Pindahkan ${dialog.file.name} ke Sampah?`}
          confirmLabel="Pindahkan ke Sampah"
          danger
          onClose={() => setDialog(null)}
          onConfirm={async () => {
            await api(`/files/${dialog.file.id}`, { method: 'DELETE' })
            setDialog(null)
            toast(`${dialog.file.name} dipindahkan ke Sampah.`)
            load()
          }}
        >
          <p>File ini tidak lagi terlihat oleh Anda dan orang yang Anda bagikan. Semua versinya tetap tersimpan dan file bisa dipulihkan dari tab Sampah.</p>
        </ConfirmDialog>
      )}
    </main>
  )
}
