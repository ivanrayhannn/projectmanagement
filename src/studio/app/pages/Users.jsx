import { useCallback, useEffect, useMemo, useState } from 'react'
import { api } from '../api.js'
import { useAuth } from '../auth.jsx'
import Dialog from '../components/Dialog.jsx'
import { ConfirmDialog } from '../components/NameDialog.jsx'
import { useToast } from '../components/Toast.jsx'
import { avatarClass, initials, relative, roleLabel } from '../format.js'
import { Icon } from '../icons.jsx'

function TempPassword({ value }) {
  const [copied, setCopied] = useState(false)
  return (
    <div className="pwbox">
      <span className="mono" aria-label="Password sementara">{value}</span>
      <button
        className="btn sm"
        type="button"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(value)
            setCopied(true)
          } catch {
            setCopied(false)
          }
        }}
      >
        {copied ? 'Tersalin' : 'Salin'}
      </button>
    </div>
  )
}

/** Kelola user (admins only): the list, add a person (temporary password shown once), reset, deactivate. */
export default function Users() {
  const { user: me } = useAuth()
  const toast = useToast()
  const [users, setUsers] = useState(null)
  const [error, setError] = useState(null)
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState('all')
  const [form, setForm] = useState({ name: '', email: '', role: 'member' })
  const [formErrors, setFormErrors] = useState({})
  const [created, setCreated] = useState(null)
  const [busy, setBusy] = useState(false)
  const [dialog, setDialog] = useState(null)

  const load = useCallback(async () => {
    try {
      setUsers((await api('/users')).data)
    } catch (e) {
      setError(e.message)
    }
  }, [])
  useEffect(() => {
    load()
  }, [load])

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase()
    return (users ?? []).filter(u => (filter === 'all' || (filter === 'on') === u.isActive) && (!q || u.name.toLowerCase().includes(q) || u.email.toLowerCase().includes(q)))
  }, [users, query, filter])

  async function add(event) {
    event.preventDefault()
    const errors = {}
    if (!form.name.trim()) errors.name = 'Nama wajib diisi.'
    if (!/^\S+@\S+\.\S+$/.test(form.email.trim())) errors.email = 'Isi email yang valid, mis. nama@contoh.id.'
    setFormErrors(errors)
    if (Object.keys(errors).length) {
      document.getElementById(errors.name ? 'n' : 'e')?.focus()
      return
    }
    setBusy(true)
    setCreated(null)
    try {
      const { data } = await api('/users', { method: 'POST', body: { name: form.name.trim(), email: form.email.trim(), role: form.role } })
      setCreated({ name: data.user.name, password: data.temporaryPassword })
      setForm({ name: '', email: '', role: 'member' })
      load()
    } catch (e) {
      if (e.code === 'email_taken') setFormErrors({ email: 'Email ini sudah terdaftar.' })
      else setFormErrors({ form: e.body?.issues?.[0]?.message ?? e.message })
    } finally {
      setBusy(false)
    }
  }

  const setActive = async (u, isActive) => {
    try {
      await api(`/users/${u.id}`, { method: 'PATCH', body: { isActive } })
      toast(isActive ? `${u.name} diaktifkan lagi.` : `${u.name} dinonaktifkan; semua sesinya dicabut.`)
      load()
    } catch (e) {
      toast(e.message, 'fail')
      throw e
    }
  }

  const fieldProps = key => ({ 'aria-invalid': formErrors[key] ? true : undefined, 'aria-describedby': formErrors[key] ? `${key}Err` : undefined })

  return (
    <main id="main" className="users">
      <div className="head">
        <h1>Kelola user<span className="n">{users?.length ?? ''}</span></h1>
        <div className="acts"><button className="btn pri" type="button" onClick={() => document.getElementById('n')?.focus()}>{Icon.plus()}Tambah user</button></div>
      </div>
      <div className="layout">
        <section aria-label="Daftar user">
          <div className="tools">
            <label className="sr" htmlFor="uq">Cari user</label>
            <input className="input" id="uq" type="search" placeholder="Cari nama atau email" value={query} onChange={e => setQuery(e.target.value)} />
            <label className="sr" htmlFor="uf">Status</label>
            <select className="input" id="uf" value={filter} onChange={e => setFilter(e.target.value)}>
              <option value="all">Semua status</option>
              <option value="on">Aktif</option>
              <option value="off">Nonaktif</option>
            </select>
          </div>
          {error && <div className="err" role="alert"><span>{error}</span></div>}
          <div className="tblwrap">
            <table className="tbl">
              <thead><tr><th>User</th><th>Peran</th><th>Status</th><th>Login terakhir</th><th>File</th><th><span className="sr">Aksi</span></th></tr></thead>
              <tbody>
                {shown.map(u => (
                  <tr key={u.id} className={`row ${u.isActive ? '' : 'off'}`}>
                    <td><span className="person"><span className={`av ${u.isActive ? avatarClass(u.id) : 'off'}`} aria-hidden="true">{initials(u.name)}</span><span><b>{u.name}</b><span className="e">{u.email}</span></span></span></td>
                    <td><span className={`tag ${u.role === 'admin' ? 'adm' : ''}`}>{roleLabel(u.role)}</span></td>
                    <td>
                      {!u.isActive ? <span className="tag fail">Nonaktif</span> : u.mustChangePassword ? <span className="tag deny">Belum ganti password</span> : <span className="tag ok"><span className="dot" />Aktif</span>}
                    </td>
                    <td>{u.lastLoginAt ? relative(u.lastLoginAt, { capital: true, withTime: true }) : 'Belum pernah'}</td>
                    <td>{u.fileCount}</td>
                    <td>
                      <div className="rowacts">
                        {u.id === me.id ? (
                          <span className="muted self">Akun Anda</span>
                        ) : u.isActive ? (
                          <>
                            <button className="btn sm" type="button" aria-label={`Reset password ${u.name}`} onClick={() => setDialog({ kind: 'reset', user: u })}>Reset password</button>
                            <button className="btn sm ghost danger" type="button" aria-label={`Nonaktifkan ${u.name}`} onClick={() => setDialog({ kind: 'off', user: u })}>Nonaktifkan</button>
                          </>
                        ) : (
                          <button className="btn sm" type="button" aria-label={`Aktifkan ${u.name}`} onClick={() => setActive(u, true).catch(() => {})}>Aktifkan</button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {users && !shown.length && <p className="empty">Tidak ada user yang cocok.</p>}
        </section>
        <aside className="side" aria-labelledby="addH">
          <h2 id="addH">Tambah user</h2>
          <form className="stack" noValidate onSubmit={add}>
            <div className="field">
              <label htmlFor="n">Nama</label>
              <input className="input" id="n" value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} {...fieldProps('name')} />
              {formErrors.name && <span className="ferr" id="nameErr">{formErrors.name}</span>}
            </div>
            <div className="field">
              <label htmlFor="e">Email</label>
              <input className="input" id="e" type="email" value={form.email} onChange={e => setForm(f => ({ ...f, email: e.target.value }))} {...fieldProps('email')} />
              {formErrors.email && <span className="ferr" id="emailErr">{formErrors.email}</span>}
            </div>
            <div className="field">
              <label htmlFor="r">Peran</label>
              <select className="input" id="r" value={form.role} onChange={e => setForm(f => ({ ...f, role: e.target.value }))}>
                <option value="member">User</option>
                <option value="admin">Admin</option>
              </select>
            </div>
            {formErrors.form && <p className="ferr" role="alert">{formErrors.form}</p>}
            <button className="btn pri" type="submit" disabled={busy}>{busy ? 'Menambahkan...' : 'Tambah user'}</button>
          </form>
          {created && (
            <>
              <div className="done" role="status">{Icon.check(14)}<span>User ditambahkan. Berikan password sementara ini; {created.name.split(' ')[0]} wajib menggantinya saat pertama masuk.</span></div>
              <TempPassword value={created.password} />
            </>
          )}
          <p>Password sementara hanya ditampilkan sekali dan tidak dicatat di log.</p>
        </aside>
      </div>

      {dialog?.kind === 'off' && (
        <ConfirmDialog title={`Nonaktifkan ${dialog.user.name}?`} confirmLabel="Nonaktifkan" danger onClose={() => setDialog(null)} onConfirm={async () => { await setActive(dialog.user, false); setDialog(null) }}>
          <p>{dialog.user.name} tidak bisa masuk lagi dan semua sesinya langsung dicabut. File dan riwayatnya tetap ada. Anda bisa mengaktifkannya lagi kapan saja.</p>
        </ConfirmDialog>
      )}
      {dialog?.kind === 'reset' && <ResetDialog user={dialog.user} onClose={() => { setDialog(null); load() }} />}
    </main>
  )
}

function ResetDialog({ user, onClose }) {
  const [password, setPassword] = useState(null)
  const [error, setError] = useState(null)
  const [busy, setBusy] = useState(false)
  return (
    <Dialog title={`Reset password ${user.name}`} onClose={onClose} width={460} initialFocus=".btn">
      <div className="stack">
        {!password ? (
          <>
            <p className="dtext">Password lama {user.name} berhenti berlaku dan semua sesinya dicabut. Anda mendapat password sementara untuk diberikan kepadanya; ia wajib menggantinya saat masuk.</p>
            {error && <p className="ferr" role="alert">{error}</p>}
            <div className="row-end">
              <button className="btn" type="button" onClick={onClose}>Batal</button>
              <button
                className="btn pri"
                type="button"
                disabled={busy}
                onClick={async () => {
                  setBusy(true)
                  try {
                    setPassword((await api(`/users/${user.id}/reset-password`, { method: 'POST' })).data.temporaryPassword)
                  } catch (e) {
                    setError(e.message)
                  } finally {
                    setBusy(false)
                  }
                }}
              >
                Reset password
              </button>
            </div>
          </>
        ) : (
          <>
            <div className="done" role="status">{Icon.check(14)}<span>Password direset. Berikan password sementara ini kepada {user.name}.</span></div>
            <TempPassword value={password} />
            <p className="muted">Hanya ditampilkan sekali dan tidak dicatat di log.</p>
            <div className="row-end"><button className="btn" type="button" onClick={onClose}>Selesai</button></div>
          </>
        )}
      </div>
    </Dialog>
  )
}
