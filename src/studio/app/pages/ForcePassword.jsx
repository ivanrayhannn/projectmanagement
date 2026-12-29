import PasswordForm from '../components/PasswordForm.jsx'
import { useAuth } from '../auth.jsx'
import { AuthLayout } from './Login.jsx'

/** Shown instead of everything else while the account must change its (temporary) password. */
export default function ForcePassword() {
  const { user, refresh, logout } = useAuth()
  return (
    <AuthLayout>
      <div className="authform">
        <h1>Ganti password dulu</h1>
        <p className="lead">Halo {user.name}. Anda masuk dengan password sementara dari admin. Buat password baru untuk melanjutkan; password sementara tidak bisa dipakai lagi.</p>
        <PasswordForm currentLabel="Password sementara" submitLabel="Simpan password baru" onDone={() => refresh()} />
        <p className="note">
          Bukan Anda? <button type="button" className="linkbtn" onClick={() => logout(false)}>Keluar</button>
        </p>
      </div>
    </AuthLayout>
  )
}
