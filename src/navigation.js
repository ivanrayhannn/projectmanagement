// Primary navigation of the pm-shell, grouped by the DX Hub flow:
// intake → delivery → contract & reporting, plus meetings and master data.
export const NAV_GROUPS = [
  {
    label: 'Overview',
    items: [
      { route: '/', label: 'DX Hub', icon: 'layout-dashboard' },
      { route: '/timeline', label: 'Overall Timeline', icon: 'calendar-range' },
    ],
  },
  {
    label: 'Intake',
    items: [
      { route: '/tickets', label: 'Freshdesk Tickets', icon: 'ticket' },
      { route: '/presales', label: 'Presales', icon: 'briefcase-business' },
      { route: '/change-requests', label: 'Change Requests', icon: 'file-diff' },
    ],
  },
  {
    label: 'Delivery',
    items: [
      { route: '/projects', label: 'Project Management', icon: 'folder-kanban' },
      { route: '/functions', label: 'Function List', icon: 'list-tree' },
      { route: '/schedule', label: 'Master Schedule', icon: 'chart-gantt' },
      { route: '/resources', label: 'Resources', icon: 'gauge' },
      { route: '/daily', label: 'Daily Progress', icon: 'notebook-pen' },
      { route: '/board', label: 'Kanban Board', icon: 'columns-3' },
      { route: '/backlog', label: 'Backlog & Sprint', icon: 'list-ordered' },
      { route: '/assignments', label: 'Assignment & My Tasks', icon: 'users-round' },
      { route: '/work-history', label: 'Work History', icon: 'history' },
    ],
  },
  {
    label: 'Contract & reporting',
    items: [
      { route: '/maintenance', label: 'Maintenance Agreements', icon: 'file-badge' },
      { route: '/reports', label: 'Monthly Report', icon: 'file-spreadsheet' },
    ],
  },
  {
    label: 'Collaboration',
    items: [
      { route: '/meetings', label: 'Meetings & Notes', icon: 'calendar-clock' },
    ],
  },
  {
    label: 'Master data',
    items: [
      { route: '/stakeholders', label: 'Stakeholders & Departments', icon: 'building-2' },
    ],
  },
]
