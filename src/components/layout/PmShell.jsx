import { useEffect, useRef, useState } from 'react'
import Icon from '../ui/Icon.jsx'
import Avatar from '../ui/Avatar.jsx'
import TaskDetail from '../records/TaskDetail.jsx'
import TicketDetail from '../records/TicketDetail.jsx'
import { GlobalSearch, NotificationsMenu, ToastHost, UserMenu, ViewAsChip } from './ShellWidgets.jsx'
import { OWN_ROLE, useRole } from '../../lib/permissions.js'
import { NAV_GROUPS } from '../../navigation.js'
import { CURRENT_USER, PROJECT_SCOPES, WORKSPACE } from '../../data/workspace.js'
import { navigate, useHashRoute } from '../../lib/useHashRoute.js'
import './PmShell.css'

function NavList({ activeRoute, onNavigate }) {
  return (
    <nav aria-label="Primary" className="pm-nav">
      {NAV_GROUPS.map(group => (
        <div key={group.label} className="pm-nav__group">
          <span className="pm-nav__group-label label-mono">{group.label}</span>
          {group.items.map(item => (
            <a
              key={item.route}
              href={'#' + item.route}
              className="pm-nav__link"
              aria-current={activeRoute === item.route ? 'page' : undefined}
              onClick={onNavigate}
            >
              <Icon name={item.icon} />
              {item.label}
            </a>
          ))}
        </div>
      ))}
    </nav>
  )
}

function Brand() {
  return (
    <a href="#/" className="pm-shell__brand">
      <span className="pm-shell__brand-mark" aria-hidden="true">
        <Icon name="workflow" />
      </span>
      <span className="pm-shell__brand-text">
        <strong className="pm-shell__brand-name">{WORKSPACE.name}</strong>
        <span className="pm-shell__brand-tagline">{WORKSPACE.tagline}</span>
      </span>
    </a>
  )
}

// Scope switcher jumps to the matching list: a project category or the maintenance agreements.
function ProjectSwitcher({ route, params }) {
  const value = route === '/maintenance' ? 'ma' : route === '/projects' ? params.get('category') ?? 'all' : 'all'
  function onChange(event) {
    const scope = event.target.value
    if (scope === 'ma') navigate('#/maintenance')
    else if (scope === 'all') navigate('#/projects')
    else navigate('#/projects?category=' + scope)
  }
  return (
    <label className="pm-shell__control pm-shell__switcher">
      <Icon name="folders" />
      <select value={value} onChange={onChange} aria-label="Project scope">
        {PROJECT_SCOPES.map(scope => (
          <option key={scope.value} value={scope.value}>{scope.label}</option>
        ))}
      </select>
      <Icon name="chevron-down" />
    </label>
  )
}

/**
 * App shell shared by every page: sticky sidebar (≥1024px), sticky topbar with search,
 * timezone, project scope, notifications and user; a modal drawer replaces the sidebar
 * below 1024px. Page content is rendered inside the 1440px layout container.
 */
export default function PmShell({ activeRoute, children }) {
  const { route, params } = useHashRoute()
  const [drawerOpen, setDrawerOpen] = useState(false)
  const drawerRef = useRef(null)
  const role = useRole()

  useEffect(() => {
    const dialog = drawerRef.current
    if (!dialog) return
    if (drawerOpen && !dialog.open) dialog.showModal()
    if (!drawerOpen && dialog.open) dialog.close()
  }, [drawerOpen])

  return (
    <div className="pm-shell">
      <aside className="pm-shell__aside">
        <div className="pm-shell__brand-wrap">
          <Brand />
        </div>
        <div className="pm-shell__navscroll">
          <NavList activeRoute={activeRoute} />
        </div>
        <div className="pm-shell__user">
          <Avatar name={CURRENT_USER.name} />
          <span className="pm-shell__user-text">
            <strong className="pm-shell__user-name">{CURRENT_USER.name}</strong>
            <span className="pm-shell__user-role">{role.id === OWN_ROLE ? CURRENT_USER.role : `Viewing as ${role.label}`}</span>
          </span>
        </div>
      </aside>

      <div className="pm-shell__main">
        <header className="pm-shell__header">
          <div className="pm-shell__topbar layout-container">
            <button
              type="button"
              className="pm-shell__control pm-shell__dockbtn"
              aria-label="Open navigation"
              aria-haspopup="dialog"
              aria-expanded={drawerOpen}
              onClick={() => setDrawerOpen(true)}
            >
              <Icon name="menu" />
            </button>

            <GlobalSearch />

            <div className="pm-shell__actions">
              <span className="pm-shell__tz">
                <Icon name="globe" />
                {WORKSPACE.timezone}
              </span>
              <ViewAsChip />
              <ProjectSwitcher route={route} params={params} />
              <NotificationsMenu />
              <UserMenu />
            </div>
          </div>
        </header>

        <dialog
          ref={drawerRef}
          className="pm-shell__drawer"
          aria-label="Workspace navigation"
          onClose={() => setDrawerOpen(false)}
          onCancel={() => setDrawerOpen(false)}
        >
          <div className="pm-shell__drawer-head">
            <Brand />
            <button
              type="button"
              className="pm-shell__icon-btn"
              aria-label="Close navigation"
              onClick={() => setDrawerOpen(false)}
            >
              <Icon name="x" />
            </button>
          </div>
          <NavList activeRoute={activeRoute} onNavigate={() => setDrawerOpen(false)} />
        </dialog>

        <div className="layout-container">{children}</div>
      </div>

      <TaskDetail taskId={params.get('task')} />
      <TicketDetail ticketId={params.get('ticket')} />
      <ToastHost />
    </div>
  )
}
