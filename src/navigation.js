// Primary navigation of the pm-shell. Only "/" (Dashboard) is built so far;
// the other routes fall back to the dashboard until their designs exist.
export const NAV_GROUPS = [
  {
    label: 'Plan',
    items: [
      { route: '/', label: 'Dashboard', icon: 'layout-dashboard' },
      { route: '/projects', label: 'Projects', icon: 'folder-kanban' },
      { route: '/function-list', label: 'Function List', icon: 'list-tree' },
      { route: '/schedule', label: 'Schedule', icon: 'gantt-chart' },
      { route: '/backlog', label: 'Backlog & Sprint', icon: 'layers' },
    ],
  },
  {
    label: 'Execute',
    items: [
      { route: '/resources', label: 'Resources', icon: 'users-round' },
      { route: '/progress', label: 'Daily Progress', icon: 'clipboard-check' },
      { route: '/board', label: 'Kanban Board', icon: 'columns-3' },
      { route: '/testing', label: 'Testing', icon: 'flask-conical' },
      { route: '/risk', label: 'Risk & Issue Log', icon: 'shield-alert' },
    ],
  },
  {
    label: 'Oversee',
    items: [
      { route: '/reports', label: 'Reports', icon: 'file-bar-chart' },
      { route: '/settings', label: 'Settings', icon: 'settings' },
    ],
  },
]
