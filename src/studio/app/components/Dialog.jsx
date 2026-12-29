import { useEffect, useId, useRef } from 'react'
import { Icon } from '../icons.jsx'

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'

/** Keeps Tab inside el; returns the keydown handler. */
export function trapTab(el, event) {
  if (event.key !== 'Tab' || !el) return
  const items = [...el.querySelectorAll(FOCUSABLE)].filter(n => n.offsetParent !== null || n === document.activeElement)
  if (!items.length) {
    event.preventDefault()
    return
  }
  const first = items[0]
  const last = items[items.length - 1]
  if (event.shiftKey && (document.activeElement === first || !el.contains(document.activeElement))) {
    event.preventDefault()
    last.focus()
  } else if (!event.shiftKey && (document.activeElement === last || !el.contains(document.activeElement))) {
    event.preventDefault()
    first.focus()
  }
}

/**
 * Modal dialog: focus moves in (to initialFocus, else the first field or button), Tab stays inside,
 * Esc and the close button call onClose, and focus returns to where it was when it closes.
 */
export default function Dialog({ title, onClose, children, footer, width, initialFocus, className = '', closeLabel }) {
  const ref = useRef(null)
  const titleId = useId()
  useEffect(() => {
    const before = document.activeElement
    const el = ref.current
    const target = (initialFocus && el.querySelector(initialFocus)) || el.querySelector('input, select, textarea') || el.querySelector(FOCUSABLE)
    target?.focus()
    return () => {
      if (before && typeof before.focus === 'function' && document.contains(before)) before.focus()
    }
  }, [initialFocus])
  // On the document, not the dialog: focus can fall to <body> when a button it was on becomes
  // disabled, and Esc and Tab must still work then.
  const close = useRef(onClose)
  close.current = onClose
  useEffect(() => {
    const onKeyDown = event => {
      if (event.defaultPrevented) return
      if (event.key === 'Escape') {
        event.preventDefault()
        close.current()
      } else trapTab(ref.current, event)
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [])
  return (
    <div className="scrim" onMouseDown={e => e.target === e.currentTarget && onClose()}>
      <div ref={ref} className={`dlg ${className}`} role="dialog" aria-modal="true" aria-labelledby={titleId} style={width ? { width } : undefined}>
        <div className="dh">
          <h2 id={titleId}>{title}</h2>
          <button className="x" type="button" aria-label={closeLabel ?? "Tutup dialog"} onClick={onClose}>
            {Icon.close()}
          </button>
        </div>
        <div className="db">{children}</div>
        {footer && <div className="df">{footer}</div>}
      </div>
    </div>
  )
}
