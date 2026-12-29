import { Fragment, useCallback, useEffect, useMemo, useState } from 'react'
import { api, qs } from '../api.js'
import { useAuth } from '../auth.jsx'
import { ACTION_GROUPS, actionLabel, actorText, describeObject, RESULT_CLASS, RESULT_LABELS } from '../auditLabels.js'
import { date, logTime, MONTHS } from '../format.js'
import { Icon } from '../icons.jsx'

const PAGE = 25
const EMPTY = { actor: '', action: '', file: '', result: '', from: '', to: '' }

const dayText = v => {
  const [y, m, d] = v.split('-').map(Number)
  return `${d} ${MONTHS[m - 1]} ${y}`
}

/** The API query for a set of filters (dates are whole local days). */
function toQuery(f) {
  return {
    actor: f.actor || undefined,
    action: f.action || undefined,
    entity_type: f.file ? 'design_file' : undefined,
    entity_id: f.file || undefined,
    result: f.result || undefined,
    from: f.from ? new Date(`${f.from}T00:00:00`).toISOString() : undefined,
    to: f.to ? new Date(`${f.to}T23:59:59.999`).toISOString() : undefined,
  }
}

function Detail({ row, names }) {
  return (
    <dl className="dgrid">
      <dt>ID aktivitas</dt><dd className="mono">{row.id}</dd>
      <dt>Waktu</dt><dd>{date(row.occurredAt)} {logTime(row.occurredAt).split(' ').pop()}</dd>
      <dt>User</dt><dd>{row.actorName ? `${row.actorName} (${row.actorEmail})` : actorText(row)}</dd>
      <dt>Aksi</dt><dd>{actionLabel(row.action)} <span className="mono muted">{row.action}</span></dd>
      {row.entityType && <><dt>Objek</dt><dd>{describeObject(row, names)} <span className="mono muted">{row.entityType} {row.entityId}</span></dd></>}
      <dt>Hasil</dt><dd>{RESULT_LABELS[row.result] ?? row.result}</dd>
      <dt>Perangkat</dt><dd>{row.userAgent ?? 'Tidak diketahui'}{row.ip ? `, IP ${row.ip}` : ''}</dd>
      {row.sessionId && <><dt>Sesi</dt><dd className="mono">{row.sessionId}</dd></>}
      <dt>Data tambahan</dt><dd><pre className="mono">{JSON.stringify(row.details ?? {}, null, 1)}</pre></dd>
    </dl>
  )
}

/** Log aktivitas: admins read everything, others their own activity and that on their files. */
export default function AuditLog() {
  const { user, isAdmin } = useAuth()
  const [filters, setFilters] = useState(EMPTY)
  const [people, setPeople] = useState([])
  const [files, setFiles] = useState([])
  const [cursors, setCursors] = useState([null])
  const [page, setPage] = useState(null)
  const [error, setError] = useState(null)
  const [open, setOpen] = useState(() => new Set())
  const [showFilters, setShowFilters] = useState(false)

  useEffect(() => {
    if (isAdmin) api('/users').then(r => setPeople(r.data)).catch(() => {})
    Promise.all(['mine', 'shared', 'trash'].map(s => api(`/files?scope=${s}`).then(r => r.data).catch(() => [])))
      .then(lists => setFiles(lists.flat()))
  }, [isAdmin])
  const names = useMemo(() => Object.fromEntries(files.map(f => [f.id, f.name])), [files])

  const query = useMemo(() => toQuery(filters), [filters])
  const cursor = cursors[cursors.length - 1]
  const load = useCallback(async () => {
    setError(null)
    setPage(null)
    try {
      setPage(await api(`/audit${qs({ ...query, limit: PAGE, cursor })}`))
    } catch (e) {
      setError(e.message)
    }
  }, [query, cursor])
  useEffect(() => {
    load()
  }, [load])

  const set = key => e => {
    setFilters(f => ({ ...f, [key]: e.target.value }))
    setCursors([null])
    setOpen(new Set())
  }
  const clear = key => {
    setFilters(f => (key ? { ...f, [key]: '', ...(key === 'from' ? { to: '' } : {}) } : EMPTY))
    setCursors([null])
  }
  const toggle = id => setOpen(s => {
    const next = new Set(s)
    if (next.has(id)) next.delete(id)
    else next.add(id)
    return next
  })

  const chips = []
  if (filters.actor) chips.push(['actor', `User: ${filters.actor === user.id ? 'Saya' : people.find(p => p.id === filters.actor)?.name ?? 'user'}`])
  if (filters.action) chips.push(['action', `Aksi: ${actionLabel(filters.action)}`])
  if (filters.file) chips.push(['file', `File: ${names[filters.file] ?? 'file'}`])
  if (filters.result) chips.push(['result', `Hasil: ${RESULT_LABELS[filters.result]}`])
  if (filters.from || filters.to) chips.push(['from', `${filters.from ? dayText(filters.from) : 'awal'} sampai ${filters.to ? dayText(filters.to) : 'sekarang'}`])

  const rows = page?.data ?? []
  const start = (cursors.length - 1) * PAGE
  const csvHref = `/api/studio/audit${qs({ ...query, format: 'csv' })}`

  return (
    <main id="main" className="log">
      <div className="head">
        <h1>Log aktivitas</h1>
        <div className="acts"><a className="btn" href={csvHref} download>{Icon.download()}Ekspor CSV</a></div>
      </div>
      <p className="scope">
        {isAdmin
          ? 'Anda admin: semua aktivitas semua user terlihat. User biasa hanya melihat aktivitasnya sendiri dan aktivitas pada file miliknya.'
          : 'Anda melihat aktivitas Anda sendiri dan aktivitas pada file milik Anda atau yang dibagikan ke Anda.'}
      </p>

      <div className="m-filter">
        <button className="btn" type="button" aria-expanded={showFilters} aria-controls="logFilters" onClick={() => setShowFilters(v => !v)}>
          {showFilters ? 'Tutup filter' : `Filter${chips.length ? ` (${chips.length} aktif)` : ''}`}
        </button>
      </div>
      <form id="logFilters" className={`filters ${showFilters ? 'open' : ''}`} onSubmit={e => e.preventDefault()} onReset={e => { e.preventDefault(); clear() }} aria-label="Filter log">
        <div className="field">
          <label htmlFor="fu">User</label>
          <select className="input" id="fu" value={filters.actor} onChange={set('actor')}>
            <option value="">Semua user</option>
            {isAdmin ? people.map(p => <option key={p.id} value={p.id}>{p.name}</option>) : <option value={user.id}>Saya ({user.name})</option>}
          </select>
        </div>
        <div className="field">
          <label htmlFor="fa">Aksi</label>
          <select className="input" id="fa" value={filters.action} onChange={set('action')}>
            <option value="">Semua aksi</option>
            {ACTION_GROUPS.map(g => (
              <optgroup key={g.label} label={g.label}>
                {g.actions.map(a => <option key={a} value={a}>{actionLabel(a)}</option>)}
              </optgroup>
            ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor="ff">File</label>
          <select className="input" id="ff" value={filters.file} onChange={set('file')}>
            <option value="">Semua file</option>
            {files.map(f => <option key={f.id} value={f.id}>{f.name}</option>)}
          </select>
        </div>
        <div className="field">
          <label htmlFor="fh">Hasil</label>
          <select className="input" id="fh" value={filters.result} onChange={set('result')}>
            <option value="">Semua hasil</option>
            <option value="success">Berhasil</option>
            <option value="failure">Gagal</option>
            <option value="denied">Ditolak</option>
          </select>
        </div>
        <fieldset className="field range-f">
          <legend>Rentang tanggal</legend>
          <div className="range">
            <input className="input" id="d1" type="date" value={filters.from} onChange={set('from')} aria-label="Dari tanggal" />
            <span className="muted">sampai</span>
            <input className="input" id="d2" type="date" value={filters.to} min={filters.from || undefined} onChange={set('to')} aria-label="Sampai tanggal" />
          </div>
        </fieldset>
        <button className="btn reset" type="reset">Hapus filter</button>
      </form>

      <div className="summary">
        <span role="status">{page ? `${page.total ?? rows.length} aktivitas${chips.length ? ' cocok' : ''}` : 'Memuat...'}</span>
        <div className="chips">
          {chips.map(([key, text]) => (
            <span className="chip" key={key}>{text}<button type="button" aria-label={`Hapus filter ${text}`} onClick={() => clear(key)}>&#x2715;</button></span>
          ))}
        </div>
      </div>
      {error && <div className="err" role="alert"><span>{error}</span></div>}

      <table className="tbl">
        <thead><tr><th style={{ width: 40 }}><span className="sr">Detail</span></th><th>Waktu</th><th>User</th><th>Aksi</th><th>Objek</th><th>Hasil</th><th>IP</th></tr></thead>
        <tbody>
          {rows.map(row => {
            const isOpen = open.has(row.id)
            return (
              <Fragment key={row.id}>
                <tr className={`row ${isOpen ? 'open' : ''}`} data-action={row.action}>
                  <td>
                    <button className="exp" type="button" aria-expanded={isOpen} aria-controls={`d-${row.id}`} aria-label={isOpen ? 'Tutup detail' : 'Buka detail'} onClick={() => toggle(row.id)}>{Icon.chevronRight()}</button>
                  </td>
                  <td className="t">{logTime(row.occurredAt)}</td>
                  <td>{actorText(row)}</td>
                  <td>{actionLabel(row.action)}</td>
                  <td className="obj">{describeObject(row, names)}</td>
                  <td><span className={`tag ${RESULT_CLASS[row.result]}`}>{RESULT_LABELS[row.result] ?? row.result}</span></td>
                  <td className="ip mono">{row.ip ?? '-'}</td>
                </tr>
                {isOpen && (
                  <tr className="detail" id={`d-${row.id}`}><td colSpan={7}><Detail row={row} names={names} /></td></tr>
                )}
              </Fragment>
            )
          })}
        </tbody>
      </table>

      <ul className="m-list">
        {rows.map(row => {
          const isOpen = open.has(row.id)
          return (
            <li key={row.id}>
              <button type="button" className="m-row" aria-expanded={isOpen} aria-controls={`md-${row.id}`} onClick={() => toggle(row.id)}>
                <span className="a">{actionLabel(row.action)}</span>
                <span className={`tag ${RESULT_CLASS[row.result]}`}>{RESULT_LABELS[row.result] ?? row.result}</span>
                <span className="o">{describeObject(row, names)}</span>
                <span className="w">{actorText(row)} · {logTime(row.occurredAt).replace(/\.\d\d$/, '')}{row.ip ? ` · ${row.ip}` : ''}</span>
              </button>
              {isOpen && <div className="m-detail" id={`md-${row.id}`}><Detail row={row} names={names} /></div>}
            </li>
          )
        })}
      </ul>
      {page && !rows.length && <p className="empty">Tidak ada aktivitas yang cocok dengan filter.</p>}

      <div className="pager">
        <span>{rows.length ? `Menampilkan ${start + 1} sampai ${start + rows.length}${page?.total != null ? ` dari ${page.total}` : ''}` : ''}</span>
        <div className="acts">
          <button className="btn" type="button" disabled={cursors.length === 1} onClick={() => setCursors(c => c.slice(0, -1))}>Sebelumnya</button>
          <button className="btn" type="button" disabled={!page?.nextCursor} onClick={() => setCursors(c => [...c, page.nextCursor])}>Berikutnya</button>
        </div>
      </div>
    </main>
  )
}
