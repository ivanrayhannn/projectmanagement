import { useCallback, useEffect, useState } from 'react'
import { api } from '../api.js'
import { useAuth } from '../auth.jsx'
import PasswordForm from '../components/PasswordForm.jsx'
import { useToast } from '../components/Toast.jsx'
import { relative } from '../format.js'

/** Ganti password from the account menu. */
export function ChangePassword() {
  const [done, setDone] = useState(null)
  return (
    <main id="main" className="narrow">
      <div className="head"><h1>Ganti password</h1></div>
      <p className="muted">Setelah password diganti, semua sesi lain akun Anda dicabut. Sesi di browser ini tetap aktif.</p>
      {done && <div className="done" role="status"><span>Password diganti. {done.revokedSessions ? `${done.revokedSessions} sesi lain dicabut.` : 'Tidak ada sesi lain yang aktif.'}</span></div>}
      <PasswordForm onDone={setDone} />
    </main>
  )
}

/** Sesi aktif: every live sign-in of the person, with revoke, and sign out everywhere. */
export function Sessions() {
  const { logout } = useAuth()
  const toast = useToast()
  const [sessions, setSessions] = useState(null)
  const [error, setError] = useState(null)
  const load = useCallback(async () => {
    try {
      setSessions((await api('/auth/sessions')).data)
    } catch (e) {
      setError(e.message)
    }
  }, [])
  useEffect(() => {
    load()
  }, [load])
  return (
    <main id="main" className="narrow">
      <div className="head">
        <h1>Sesi aktif<span className="n">{sessions?.length ?? ''}</span></h1>
        <div className="acts"><button className="btn danger" type="button" onClick={() => logout(true)}>Keluar dari semua perangkat</button></div>
      </div>
      <p className="muted">Setiap browser tempat Anda masuk adalah satu sesi. Cabut sesi yang tidak Anda kenali; perangkat itu harus masuk lagi.</p>
      {error && <div className="err" role="alert"><span>{error}</span></div>}
      <div className="tblwrap">
        <table className="tbl">
          <thead><tr><th>Perangkat</th><th>IP</th><th>Masuk</th><th>Terakhir aktif</th><th><span className="sr">Aksi</span></th></tr></thead>
          <tbody>
            {sessions?.map(s => (
              <tr key={s.id} className="row">
                <td><b>{s.browser}</b>{s.current && <span className="tag ok cur-tag">Sesi ini</span>}</td>
                <td className="mono">{s.ip ?? 'Tidak diketahui'}</td>
                <td>{relative(s.createdAt, { capital: true, withTime: true })}</td>
                <td>{relative(s.lastSeenAt, { capital: true, withTime: true })}</td>
                <td className="rowacts">
                  {s.current ? (
                    <button className="btn sm" type="button" onClick={() => logout(false)}>Keluar</button>
                  ) : (
                    <button
                      className="btn sm ghost danger"
                      type="button"
                      aria-label={`Cabut sesi ${s.browser}`}
                      onClick={async () => {
                        try {
                          await api(`/auth/sessions/${s.id}`, { method: 'DELETE' })
                          toast(`Sesi ${s.browser} dicabut.`)
                          load()
                        } catch (e) {
                          toast(e.message, 'fail')
                        }
                      }}
                    >
                      Cabut
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </main>
  )
}
