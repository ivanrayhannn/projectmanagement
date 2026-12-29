import { useState } from 'react'
import art from '../../../../design/figcraft/dashboard-mobil/order-1-initial.png'
import { api } from '../api.js'
import { useAuth } from '../auth.jsx'
import { Icon } from '../icons.jsx'

/** The sign-in screen (also the frame of the forced password change). */
export function AuthLayout({ children }) {
  return (
    <div className="auth">
      <section className="side">
        <span className="brand auth-brand">{Icon.brand()}Studio</span>
        {children}
      </section>
      <section className="art" aria-hidden="true">
        <figure>
          <div className="th"><img src={art} alt="" width="1440" height="900" /></div>
          <figcaption>Contoh desain FigCraft: dashboard-mobil, layar daftar order</figcaption>
        </figure>
      </section>
    </div>
  )
}

export default function Login() {
  const { setUser, notice, clearNotice } = useAuth()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState(null)
  const [busy, setBusy] = useState(false)

  async function submit(event) {
    event.preventDefault()
    if (!email.trim() || !password) {
      setError({ kind: 'wrong', field: !email.trim() ? 'email' : 'password', message: 'Isi email dan password Anda.' })
      return
    }
    setBusy(true)
    setError(null)
    try {
      const { data } = await api('/auth/login', { method: 'POST', body: { email: email.trim(), password } })
      clearNotice()
      setUser(data.user)
    } catch (e) {
      if (e.code === 'account_inactive') setError({ kind: 'off', message: 'Akun ini dinonaktifkan oleh admin. Hubungi admin Studio untuk mengaktifkannya lagi.' })
      else if (e.code === 'too_many_attempts') {
        const minutes = Math.max(1, Math.ceil((e.retryAfter ?? e.body.retryAfterSeconds ?? 900) / 60))
        setError({ kind: 'off', message: `Terlalu banyak percobaan masuk yang gagal. Coba lagi dalam ${minutes} menit.` })
      } else if (e.code === 'invalid_credentials') setError({ kind: 'wrong', field: 'password', message: 'Email atau password salah. Periksa lagi, lalu coba masuk.' })
      else setError({ kind: 'wrong', message: e.message })
    } finally {
      setBusy(false)
    }
  }

  const invalid = field => (error?.kind === 'wrong' && error.field === field ? { 'aria-invalid': true, 'aria-describedby': 'loginErr' } : {})
  return (
    <AuthLayout>
      <form noValidate onSubmit={submit} aria-labelledby="loginH">
        <h1 id="loginH">Masuk ke Studio</h1>
        <p className="lead">File desain FigCraft Anda dan yang dibagikan ke Anda.</p>
        {notice && !error && <div className="err info" role="status">{Icon.alert()}<span>{notice}</span></div>}
        {error && (
          <div className={`err ${error.kind === 'off' ? 'off' : ''}`} role="alert" id="loginErr">
            {error.kind === 'off' ? Icon.blocked() : Icon.alert()}
            <span>{error.message}</span>
          </div>
        )}
        <div className="field">
          <label htmlFor="em">Email</label>
          <input className="input" id="em" type="email" autoComplete="username" value={email} onChange={e => setEmail(e.target.value)} {...invalid('email')} />
        </div>
        <div className="field">
          <label htmlFor="pw">Password</label>
          <input className="input" id="pw" type="password" autoComplete="current-password" value={password} onChange={e => setPassword(e.target.value)} {...invalid('password')} />
        </div>
        <button className="btn pri" type="submit" disabled={busy}>{busy ? 'Masuk...' : 'Masuk'}</button>
        <p className="note">Lupa password? Minta admin mereset password Anda dari halaman Kelola user.</p>
      </form>
    </AuthLayout>
  )
}
