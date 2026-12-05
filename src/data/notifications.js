// Seed notifications for the topbar bell (mock). href opens the related record.
export const NOTIFICATIONS = [
  { id: 'N-3', date: '2026-11-26', text: 'CR-019 WhatsApp channel is waiting for approval', href: '#/change-requests?id=CR-019', icon: 'file-diff', read: false },
  { id: 'N-2', date: '2026-11-26', text: 'MA-2026-04 HRMS Payroll Hypercare is at 94% of quota and ends 30 Nov', href: '#/maintenance?id=MA-2026-04', icon: 'gauge', read: false },
  { id: 'N-1', date: '2026-11-26', text: '2 work entries are waiting for review', href: '#/work-history?status=logged', icon: 'history', read: false },
]
