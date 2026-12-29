import { createContext, useCallback, useContext, useRef, useState } from 'react'
import { Icon } from '../icons.jsx'

// Short confirmations ("Salinan dibuat"), read out by screen readers through a polite live region.
const ToastContext = createContext(() => {})
export const useToast = () => useContext(ToastContext)

export function ToastProvider({ children }) {
  const [toast, setToast] = useState(null)
  const timer = useRef(null)
  const show = useCallback((text, kind = 'ok') => {
    clearTimeout(timer.current)
    setToast({ text, kind, key: Date.now() })
    timer.current = setTimeout(() => setToast(null), 6000)
  }, [])
  return (
    <ToastContext.Provider value={show}>
      {children}
      <div className="toasts" role="status" aria-live="polite">
        {toast && (
          <div key={toast.key} className={`toast ${toast.kind}`}>
            {toast.kind === 'ok' ? Icon.check() : Icon.alert(12)}
            <span>{toast.text}</span>
            <button type="button" className="x sm" aria-label="Tutup pemberitahuan" onClick={() => setToast(null)}>{Icon.close(10)}</button>
          </div>
        )}
      </div>
    </ToastContext.Provider>
  )
}
