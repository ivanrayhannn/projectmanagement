import { useCallback, useEffect, useState } from 'react'
import { api } from '../api.js'
import { avatarClass, initials } from '../format.js'
import Dialog from './Dialog.jsx'

/** Share a file (owner only): add people by e-mail as viewer or editor, change their role, remove them. */
export default function ShareDialog({ file, onClose, onChanged }) {
  const [shares, setShares] = useState(null)
  const [email, setEmail] = useState('')
  const [role, setRole] = useState('viewer')
  const [error, setError] = useState(null)
  const [flash, setFlash] = useState(null)
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    const { data } = await api(`/files/${file.id}/shares`)
    setShares(data)
  }, [file.id])
  useEffect(() => {
    load().catch(e => setError(e.message))
  }, [load])

  async function add(event) {
    event.preventDefault()
    const value = email.trim()
    if (!/^\S+@\S+\.\S+$/.test(value)) {
      setError('Isi email user Studio, mis. nama@contoh.id.')
      return
    }
    setBusy(true)
    setError(null)
    try {
      const { data } = await api(`/files/${file.id}/shares`, { method: 'PUT', body: { email: value, role } })
      setEmail('')
      document.getElementById('shE')?.focus()
      setFlash(data?.change === 'updated' ? `Peran ${value} diubah.` : data?.change === 'unchanged' ? `${value} sudah punya akses itu.` : `${value} ditambahkan sebagai ${role}.`)
      await load()
      onChanged?.()
    } catch (e) {
      setError(e.body?.issues?.[0]?.message ?? e.message)
    } finally {
      setBusy(false)
    }
  }
  async function change(share, next) {
    try {
      await api(`/files/${file.id}/shares`, { method: 'PUT', body: { email: share.user.email, role: next } })
      setFlash(`${share.user.name} sekarang ${next}.`)
      await load()
      onChanged?.()
    } catch (e) {
      setError(e.message)
    }
  }
  async function revoke(share) {
    try {
      await api(`/files/${file.id}/shares?userId=${encodeURIComponent(share.user.id)}`, { method: 'DELETE' })
      setFlash(`Akses ${share.user.name} dicabut.`)
      await load()
      onChanged?.()
    } catch (e) {
      setError(e.message)
    }
  }

  return (
    <Dialog
      title={`Bagikan ${file.name}`}
      closeLabel="Tutup dialog bagikan"
      onClose={onClose}
      width={520}
      footer={<><span>Setiap perubahan akses dicatat di Log aktivitas.</span><button className="btn" type="button" onClick={onClose}>Selesai</button></>}
    >
      <form className="add" noValidate onSubmit={add}>
        <label className="sr" htmlFor="shE">Email user</label>
        <input className="input" id="shE" type="email" placeholder="Email user Studio" value={email} onChange={e => setEmail(e.target.value)} aria-invalid={error ? true : undefined} aria-describedby={`shHint${error ? ' shErr' : ''}`} />
        <label className="sr" htmlFor="shR">Peran</label>
        <select className="input" id="shR" value={role} onChange={e => setRole(e.target.value)}>
          <option value="viewer">Viewer</option>
          <option value="editor">Editor</option>
        </select>
        <button className="btn pri addbtn" type="submit" disabled={busy}>Tambah akses</button>
      </form>
      {error && <p className="ferr" id="shErr" role="alert">{error}</p>}
      <p className="hint" id="shHint">Hanya user yang sudah terdaftar di Studio. Editor bisa menyimpan versi baru; viewer hanya membuka dan mengunduh.</p>
      <p className="flash" role="status">{flash}</p>
      <ul className="who" aria-label="Orang yang punya akses">
        <li>
          <span className="person"><span className={`av ${avatarClass(file.owner.id)}`} aria-hidden="true">{initials(file.owner.name)}</span><span><b>{file.owner.name}</b><span>{file.owner.email}</span></span></span>
          <span className="owner-l">Pemilik</span>
        </li>
        {shares?.map(share => (
          <li key={share.user.id}>
            <span className="person"><span className={`av ${avatarClass(share.user.id)}`} aria-hidden="true">{initials(share.user.name)}</span><span><b>{share.user.name}</b><span>{share.user.email}{share.user.isActive ? '' : ' (nonaktif)'}</span></span></span>
            <label className="sr" htmlFor={`r-${share.user.id}`}>Peran {share.user.name}</label>
            <select className="input" id={`r-${share.user.id}`} value={share.role} onChange={e => change(share, e.target.value)}>
              <option value="editor">Editor</option>
              <option value="viewer">Viewer</option>
            </select>
            <button className="btn ghost danger" type="button" aria-label={`Cabut akses ${share.user.name}`} onClick={() => revoke(share)}>Cabut</button>
          </li>
        ))}
      </ul>
      {shares && !shares.length && <p className="muted">Belum dibagikan ke siapa pun.</p>}
    </Dialog>
  )
}
