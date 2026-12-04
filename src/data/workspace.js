// Mock workspace context for the shell (signed-in user, project scope, notifications).
// Replace with API data once the backend exists.
export const CURRENT_USER = { name: 'Rangga Aditama', role: 'Project Manager' }

export const WORKSPACE = { name: 'Axis Delivery', tagline: 'IT Delivery Workspace', timezone: 'GMT+7' }

export const PROJECT_SCOPES = [
  { value: 'all', label: 'All projects' },
  { value: 'crm', label: 'CRM Revamp' },
  { value: 'core', label: 'Core Banking Migration' },
  { value: 'hrms', label: 'HRMS Phase 2' },
  { value: 'edi', label: 'Vendor EDI Gateway' },
]

export const UNREAD_NOTIFICATIONS = 3
