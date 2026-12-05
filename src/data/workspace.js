// Mock workspace context for the shell (signed-in user, project scope, notifications).
// Replace with API data once the backend exists.
export const CURRENT_USER = { name: 'Rangga Aditama', role: 'Project Manager' }

export const WORKSPACE = { name: 'DX Hub', tagline: 'Integrated Work Management', timezone: 'GMT+7' }

export const PROJECT_SCOPES = [
  { value: 'all', label: 'All projects' },
  { value: 'after-order', label: 'DX After Order' },
  { value: 'before-order', label: 'DX Before Order' },
  { value: 'cr', label: 'Change Requests' },
  { value: 'ma', label: 'Maintenance Agreements' },
]

export const UNREAD_NOTIFICATIONS = 3
