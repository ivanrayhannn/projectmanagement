import { useEffect, useMemo, useRef, useState } from 'react'
import Icon from '../ui/Icon.jsx'
import Avatar from '../ui/Avatar.jsx'
import { dismissToast, resetDb, toast, useDb, useToasts } from '../../store/db.js'
import { markAllNotificationsRead, markNotificationRead } from '../../store/actions.js'
import { CURRENT_USER } from '../../data/workspace.js'
import { formatShort } from '../../lib/dates.js'
import { navigate } from '../../lib/useHashRoute.js'
import { OWN_ROLE, ROLES, roleById, setRole, useRole } from '../../lib/permissions.js'

// Closes a popover on outside click or Escape.
function useDismiss(open, setOpen) {
  const ref = useRef(null)
  useEffect(() => {
    if (!open) return
    const onDown = event => {
      if (ref.current && !ref.current.contains(event.target)) setOpen(false)
    }
    const onKey = event => {
      if (event.key === 'Escape') setOpen(false)
    }
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [open, setOpen])
  return ref
}

function searchIndex(db) {
  return [
    ...db.tasks.map(t => ({ key: 'task:' + t.id, icon: 'list-checks', kind: 'Task', code: t.id, label: t.title, href: `#/board?task=${t.id}` })),
    ...db.tickets.map(t => ({ key: 'ticket:' + t.id, icon: 'ticket', kind: 'Ticket', code: t.id, label: `${t.subject} · ${t.company}`, href: `#/tickets?ticket=${t.id}` })),
    ...db.projects.map(p => ({ key: 'project:' + p.id, icon: 'folder-kanban', kind: 'Project', code: p.code, label: p.name, href: `#/projects?id=${p.id}` })),
    ...db.agreements.map(ma => ({ key: 'ma:' + ma.id, icon: 'file-badge', kind: 'MA', code: ma.id, label: `${ma.name} · ${ma.client}`, href: `#/maintenance?id=${ma.id}` })),
    ...db.changeRequests.map(cr => ({ key: 'cr:' + cr.id, icon: 'file-diff', kind: 'CR', code: cr.id, label: cr.title, href: `#/change-requests?id=${cr.id}` })),
    ...db.presales.map(ps => ({ key: 'ps:' + ps.id, icon: 'briefcase-business', kind: 'Presales', code: ps.id, label: `${ps.title} · ${ps.client}`, href: `#/presales?id=${ps.id}` })),
    ...db.meetings.map(m => ({ key: 'mtg:' + m.id, icon: 'calendar-clock', kind: 'Meeting', code: m.id, label: m.title, href: `#/meetings?id=${m.id}` })),
    ...db.stakeholders.map(s => ({ key: 'sh:' + s.id, icon: 'contact-round', kind: 'Stakeholder', code: db.departments.find(d => d.id === s.departmentId)?.code ?? '—', label: `${s.name} · ${s.position}`, href: `#/stakeholders?view=list` })),
  ]
}

/** Topbar search across tasks, tickets, projects, MAs, CRs, presales, meetings and stakeholders. ⌘K / Ctrl+K focuses it. */
export function GlobalSearch() {
  const db = useDb()
  const [query, setQuery] = useState('')
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(0)
  const ref = useDismiss(open, setOpen)
  const inputRef = useRef(null)
  const index = useMemo(() => searchIndex(db), [db])
  const q = query.trim().toLowerCase()
  const results = q ? index.filter(r => `${r.code} ${r.label} ${r.kind}`.toLowerCase().includes(q)).slice(0, 8) : []

  useEffect(() => {
    const onKey = event => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        inputRef.current?.focus()
      }
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [])

  function go(result) {
    navigate(result.href)
    setOpen(false)
    setQuery('')
    inputRef.current?.blur()
  }

  function onKeyDown(event) {
    if (event.key === 'ArrowDown') {
      event.preventDefault()
      setActive(i => Math.min(i + 1, results.length - 1))
    } else if (event.key === 'ArrowUp') {
      event.preventDefault()
      setActive(i => Math.max(i - 1, 0))
    } else if (event.key === 'Enter' && results[active]) {
      event.preventDefault()
      go(results[active])
    }
  }

  return (
    <div className="pm-shell__search-wrap" ref={ref}>
      <label className="pm-shell__search">
        <Icon name="search" />
        <span className="sr-only">Global search</span>
        <input
          ref={inputRef}
          className="pm-shell__search-input"
          type="search"
          placeholder="Search tasks, tickets, projects, contracts"
          aria-label="Global search"
          role="combobox"
          aria-expanded={open && q !== ''}
          aria-controls="global-search-results"
          value={query}
          onChange={event => {
            setQuery(event.target.value)
            setActive(0)
            setOpen(true)
          }}
          onFocus={() => setOpen(true)}
          onKeyDown={onKeyDown}
        />
        <kbd className="pm-shell__kbd">⌘K</kbd>
      </label>
      {open && q ? (
        <div className="popover pm-shell__search-pop">
          {results.length === 0 ? <p className="hint popover__head">No match for “{query}”.</p> : (
            <ul id="global-search-results" className="popover__list" role="listbox" aria-label="Search results">
              {results.map((r, i) => (
                <li key={r.key} role="option" aria-selected={i === active}>
                  <button type="button" className="popover__item" aria-selected={i === active} onMouseEnter={() => setActive(i)} onClick={() => go(r)}>
                    <Icon name={r.icon} />
                    <span className="popover__item-text">
                      <span>{r.label}</span>
                      <span className="mono-faint">{r.kind} · {r.code}</span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      ) : null}
    </div>
  )
}

export function NotificationsMenu() {
  const db = useDb()
  const [open, setOpen] = useState(false)
  const ref = useDismiss(open, setOpen)
  const unread = db.notifications.filter(n => !n.read).length
  return (
    <div className="pm-shell__pop-wrap" ref={ref}>
      <button
        type="button"
        className="pm-shell__control pm-shell__icon-btn"
        aria-label={`Notifications, ${unread} unread`}
        aria-expanded={open}
        onClick={() => setOpen(o => !o)}
      >
        <Icon name="bell" />
        {unread > 0 ? <span className="pm-shell__badge" aria-hidden="true"></span> : null}
      </button>
      {open ? (
        <div className="popover" role="dialog" aria-label="Notifications">
          <div className="popover__head">
            <strong>Notifications</strong>
            {unread > 0 ? <button type="button" className="link-btn" onClick={markAllNotificationsRead}>Mark all read</button> : <span className="hint">All caught up</span>}
          </div>
          <ul className="popover__list">
            {db.notifications.map(n => (
              <li key={n.id}>
                <a
                  href={n.href}
                  className={'popover__item' + (n.read ? '' : ' is-unread')}
                  onClick={() => {
                    markNotificationRead(n.id)
                    setOpen(false)
                  }}
                >
                  <Icon name={n.icon} />
                  <span className="popover__item-text">
                    <span>{n.text}</span>
                    <span className="mono-faint">{formatShort(n.date)}</span>
                  </span>
                  {n.read ? null : <span className="popover__dot" aria-label="Unread"></span>}
                </a>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  )
}

// Shown while the app is previewed with another role: says which, and goes back in one click.
export function ViewAsChip() {
  const role = useRole()
  if (role.id === OWN_ROLE) return null
  return (
    <button
      type="button"
      className="pm-shell__viewas"
      aria-label={`Viewing as ${role.label}. Back to ${roleById[OWN_ROLE].label}`}
      title={`Back to ${roleById[OWN_ROLE].label}`}
      onClick={() => {
        setRole(OWN_ROLE)
        toast(`Back to ${roleById[OWN_ROLE].label}`, 'info')
      }}
    >
      <Icon name="eye" />
      <span>As {role.label}</span>
      <Icon name="x" />
    </button>
  )
}

export function UserMenu() {
  const [open, setOpen] = useState(false)
  const ref = useDismiss(open, setOpen)
  const role = useRole()
  return (
    <div className="pm-shell__pop-wrap" ref={ref}>
      <button type="button" className="pm-shell__avatar-btn" aria-label={`${CURRENT_USER.name}, account menu`} aria-expanded={open} onClick={() => setOpen(o => !o)}>
        <Avatar name={CURRENT_USER.name} outlined />
      </button>
      {open ? (
        <div className="popover pm-shell__user-pop" role="dialog" aria-label="Account">
          <div className="popover__head">
            <span className="popover__item-text">
              <strong>{CURRENT_USER.name}</strong>
              <span className="hint">{CURRENT_USER.role}</span>
            </span>
          </div>
          <label className="pm-shell__viewas-field">
            <span className="label-mono">View as (prototype)</span>
            <select
              className="input"
              value={role.id}
              aria-describedby="view-as-hint"
              onChange={event => {
                setRole(event.target.value)
                toast(`Viewing as ${roleById[event.target.value].label}`, 'info')
              }}
            >
              {ROLES.map(r => <option key={r.id} value={r.id}>{r.label}{r.id === OWN_ROLE ? ' (your role)' : ''}</option>)}
            </select>
            <span id="view-as-hint" className="hint">{role.text}</span>
          </label>
          <a className="popover__item" href="#/assignments" onClick={() => setOpen(false)}>
            <Icon name="user-check" />
            <span className="popover__item-text"><span>My tasks</span></span>
          </a>
          <button
            type="button"
            className="popover__item"
            onClick={() => {
              if (window.confirm('Reset all demo data to the starting state? Changes made in this prototype will be lost.')) {
                resetDb()
                toast('Demo data reset', 'info')
              }
              setOpen(false)
            }}
          >
            <Icon name="history" />
            <span className="popover__item-text">
              <span>Reset demo data</span>
              <span className="hint">Prototype only: changes are kept in this browser</span>
            </span>
          </button>
        </div>
      ) : null}
    </div>
  )
}

export function ToastHost() {
  const toasts = useToasts()
  return (
    <ul className="toasts" aria-live="polite">
      {toasts.map(t => (
        <li key={t.id} className={'toast tone-' + t.tone}>
          <Icon name={t.tone === 'warning' ? 'triangle-alert' : t.tone === 'info' ? 'info' : 'circle-check'} />
          <span className="toast__text">{t.message}</span>
          <button type="button" className="icon-btn" aria-label="Dismiss" onClick={() => dismissToast(t.id)}>
            <Icon name="x" />
          </button>
        </li>
      ))}
    </ul>
  )
}
