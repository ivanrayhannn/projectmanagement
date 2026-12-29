import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react'
import { api, onAuthProblem } from './api.js'

// The signed-in person (GET auth/me). null: signed out; undefined: still checking.
const AuthContext = createContext(null)
export const useAuth = () => useContext(AuthContext)

export function AuthProvider({ children }) {
  const [user, setUser] = useState(undefined)
  const [notice, setNotice] = useState(null)
  const userRef = useRef(user)
  userRef.current = user

  const refresh = useCallback(async () => {
    try {
      const { data } = await api('/auth/me?optional=1')
      setUser(data?.user ?? null)
      return data?.user ?? null
    } catch (error) {
      if (error.status === 401) setUser(null)
      else throw error
      return null
    }
  }, [])

  useEffect(() => {
    refresh().catch(() => setUser(null))
    return onAuthProblem(error => {
      if (error.status === 401) {
        if (userRef.current) setNotice('Sesi Anda berakhir atau dicabut. Masuk lagi untuk melanjutkan.')
        setUser(null)
      } else if (error.code === 'password_change_required') setUser(current => (current ? { ...current, mustChangePassword: true } : current))
    })
  }, [refresh])

  const value = {
    user,
    setUser,
    refresh,
    notice,
    clearNotice: () => setNotice(null),
    isAdmin: user?.role === 'admin',
    async logout(all = false) {
      try {
        await api(all ? '/auth/logout-all' : '/auth/logout', { method: 'POST' })
      } finally {
        setNotice(all ? 'Anda sudah keluar dari semua perangkat.' : null)
        setUser(null)
      }
    },
  }
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}
