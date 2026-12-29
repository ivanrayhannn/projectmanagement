import { useEffect, useRef, useState } from 'react'
import { useAuth } from '../auth.jsx'
import { avatarClass, initials, roleLabel } from '../format.js'
import { Icon } from '../icons.jsx'

/** Top bar of the Studio screens: brand, main menu (icons only at 390 px, with aria-label), account menu. */
export default function TopBar({ page }) {
  const { user, isAdmin, logout } = useAuth()
  const [open, setOpen] = useState(false)
  const button = useRef(null)
  const menu = useRef(null)

  useEffect(() => {
    if (!open) return
    menu.current?.querySelector('[role=menuitem]')?.focus()
    const away = event => {
      if (!menu.current?.contains(event.target) && !button.current?.contains(event.target)) setOpen(false)
    }
    document.addEventListener('mousedown', away)
    return () => document.removeEventListener('mousedown', away)
  }, [open])

  const close = (focusButton = true) => {
    setOpen(false)
    if (focusButton) button.current?.focus()
  }
  const onMenuKey = event => {
    const items = [...menu.current.querySelectorAll('[role=menuitem]')]
    const at = items.indexOf(document.activeElement)
    if (event.key === 'Escape') {
      event.preventDefault()
      close()
    } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault()
      const next = (at + (event.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length
      items[next].focus()
    } else if (event.key === 'Home' || event.key === 'End') {
      event.preventDefault()
      items[event.key === 'Home' ? 0 : items.length - 1].focus()
    } else if (event.key === 'Tab') close(false)
  }
  const go = href => {
    close(false)
    window.location.hash = href
  }

  const link = (id, href, label, icon) => (
    <a href={href} aria-label={label} aria-current={page === id ? 'page' : undefined}>
      {icon}
      <span>{label}</span>
    </a>
  )

  return (
    <header className="bar">
      <a className="brand" href="#/">{Icon.brand()}Studio</a>
      <nav className="nav" aria-label="Menu utama">
        {link('home', '#/', 'Home', Icon.home())}
        {isAdmin && link('users', '#/users', 'Kelola user', Icon.users())}
        {link('log', '#/log', 'Log aktivitas', Icon.log())}
      </nav>
      <div className="spacer" />
      <div className="acct">
        <button ref={button} type="button" aria-haspopup="menu" aria-expanded={open} aria-controls="acctMenu" aria-label={`Akun ${user.name}`} onClick={() => setOpen(v => !v)}>
          <span className={`av ${avatarClass(user.id)}`} aria-hidden="true">{initials(user.name)}</span>
          <span className="nm">{user.name}</span>
          {Icon.chevron()}
        </button>
        {open && (
          <div ref={menu} className="menu" role="menu" id="acctMenu" aria-label="Menu akun" onKeyDown={onMenuKey}>
            <div className="who">
              <b>{user.name}</b>
              <span className="muted">{user.email}</span>
              <br />
              <span className="muted">Peran: {roleLabel(user.role)}</span>
            </div>
            <button role="menuitem" type="button" tabIndex={-1} onClick={() => go('#/password')}>Ganti password</button>
            <button role="menuitem" type="button" tabIndex={-1} onClick={() => go('#/sessions')}>Sesi aktif</button>
            <button role="menuitem" type="button" tabIndex={-1} onClick={() => { close(false); logout(false) }}>Keluar</button>
            <button role="menuitem" type="button" tabIndex={-1} onClick={() => { close(false); logout(true) }}>Keluar dari semua perangkat</button>
          </div>
        )}
      </div>
    </header>
  )
}
