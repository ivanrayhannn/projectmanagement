import { useEffect } from 'react'
import { useHashRoute } from '../../lib/useHashRoute.js'
import { AuthProvider, useAuth } from './auth.jsx'
import { ToastProvider, useToast } from './components/Toast.jsx'
import TopBar from './components/TopBar.jsx'
import { ChangePassword, Sessions } from './pages/Account.jsx'
import AuditLog from './pages/AuditLog.jsx'
import FilePage from './pages/FilePage.jsx'
import ForcePassword from './pages/ForcePassword.jsx'
import Home from './pages/Home.jsx'
import Login from './pages/Login.jsx'
import Users from './pages/Users.jsx'

// Studio routes (hash, under /studio/): #/ Home, #/file/<id>, #/users (admins), #/log,
// #/password, #/sessions. Signed out: the sign-in screen; with a temporary password: the forced
// password change, whatever the route.

const TITLES = { home: 'Home', users: 'Kelola user', log: 'Log aktivitas', password: 'Ganti password', sessions: 'Sesi aktif' }

function Routes() {
  const { user, isAdmin } = useAuth()
  const toast = useToast()
  const { route, params } = useHashRoute()
  const fileId = route.match(/^\/file\/([^/]+)$/)?.[1]
  const page = fileId ? 'file' : route === '/users' ? 'users' : route === '/log' ? 'log' : route === '/password' ? 'password' : route === '/sessions' ? 'sessions' : 'home'
  const blocked = page === 'users' && user && !isAdmin

  useEffect(() => {
    if (blocked) {
      toast('Halaman Kelola user khusus admin.', 'fail')
      window.location.replace('#/')
    }
  }, [blocked, toast])
  useEffect(() => {
    if (user === null) document.title = 'Studio · Masuk'
    else if (user?.mustChangePassword) document.title = 'Studio · Ganti password'
    else if (page !== 'file') document.title = `Studio · ${TITLES[page]}`
    if (page !== 'file') window.scrollTo(0, 0)
  }, [page, user])

  if (user === undefined) return <p className="loading" role="status">Memuat Studio...</p>
  if (user === null) return <Login />
  if (user.mustChangePassword) return <ForcePassword />
  if (page === 'file') return <FilePage key={fileId} fileId={decodeURIComponent(fileId)} />
  if (blocked) return null
  return (
    <>
      <a className="skip" href="#main" onClick={e => { e.preventDefault(); document.getElementById('main')?.focus() }}>Lewati ke konten</a>
      <TopBar page={page} />
      {page === 'users' && <Users />}
      {page === 'log' && <AuditLog />}
      {page === 'password' && <ChangePassword />}
      {page === 'sessions' && <Sessions />}
      {page === 'home' && <Home params={params} />}
    </>
  )
}

export default function App() {
  return (
    <ToastProvider>
      <AuthProvider>
        <Routes />
      </AuthProvider>
    </ToastProvider>
  )
}
