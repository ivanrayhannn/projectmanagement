// Tickets and tasks on the shared board (mock). A task belongs to a project or an MA and may come from a Freshdesk ticket.
export const TASK_STATUSES = [
  { id: 'open', label: 'Open', tone: 'info' },
  { id: 'progress', label: 'On Progress', tone: 'warning' },
  { id: 'pending', label: 'Pending', tone: 'danger' },
  { id: 'done', label: 'Done', tone: 'positive' },
]

export const TASKS = [
  { id: 'TSK-212', title: 'Fix payroll slip job for contract staff', status: 'open', assignee: 'bayu', target: { type: 'ma', id: 'MA-2026-04' }, ticketId: 'FD-48231', estimate: 6, due: '2026-11-27', priority: 'Urgent' },
  { id: 'TSK-211', title: 'SIT script: WhatsApp case intake (draft CR)', status: 'open', assignee: 'ardy', target: { type: 'project', id: 'crm' }, estimate: 8, due: '2026-12-02', priority: 'Medium' },
  { id: 'TSK-210', title: 'Map EDI 856 ASN segments to vendor spec', status: 'progress', assignee: 'bayu', target: { type: 'project', id: 'edi' }, ticketId: 'FD-48139', estimate: 12, due: '2026-11-28', priority: 'High' },
  { id: 'TSK-209', title: 'Depot filter on fleet dashboard', status: 'progress', assignee: 'ilham', target: { type: 'ma', id: 'MA-2026-07' }, ticketId: 'FD-48219', estimate: 5, due: '2026-11-29', priority: 'Medium' },
  { id: 'TSK-208', title: 'BRD: data warehouse source extract rules', status: 'progress', assignee: 'jundi', target: { type: 'project', id: 'datawh' }, estimate: 16, due: '2026-12-01', priority: 'High' },
  { id: 'TSK-207', title: 'Printer driver rollout — Bandung branches', status: 'pending', assignee: 'ardy', target: { type: 'ma', id: 'MA-2026-05' }, ticketId: 'FD-48188', estimate: 4, due: '2026-11-30', priority: 'Low', blocker: 'Waiting for branch visit schedule' },
  { id: 'TSK-206', title: 'Vendor API sandbox access for CRM SIT', status: 'pending', assignee: 'rangga', target: { type: 'project', id: 'crm' }, estimate: 2, due: '2026-11-28', priority: 'High', blocker: 'Vendor procurement approval' },
  { id: 'TSK-205', title: 'Investigate teller cash position mismatch', status: 'progress', assignee: 'bayu', target: { type: 'ma', id: 'MA-2026-02' }, ticketId: 'FD-48204', estimate: 8, due: '2026-11-27', priority: 'High' },
  { id: 'TSK-204', title: 'UAT scenario pack — payroll cycle 2', status: 'progress', assignee: 'ardy', target: { type: 'project', id: 'hrms' }, estimate: 10, due: '2026-12-04', priority: 'Medium' },
  { id: 'TSK-203', title: 'Tune VPN login rule thresholds', status: 'done', assignee: 'ilham', target: { type: 'project', id: 'siem' }, ticketId: 'FD-48166', estimate: 4, due: '2026-11-21', priority: 'High' },
  { id: 'TSK-202', title: 'Reconciliation report spec (CR-018)', status: 'done', assignee: 'jundi', target: { type: 'project', id: 'core' }, estimate: 6, due: '2026-11-20', priority: 'Medium' },
  { id: 'TSK-201', title: 'Hypercare roster for ITSM go-live', status: 'done', assignee: 'rangga', target: { type: 'project', id: 'itsm' }, estimate: 3, due: '2026-11-19', priority: 'Low' },
  { id: 'TSK-200', title: 'Service catalogue screens — ITSM portal', status: 'open', assignee: 'ilham', target: { type: 'project', id: 'itsm' }, estimate: 14, due: '2026-12-05', priority: 'Medium' },
  { id: 'TSK-199', title: 'Parallel run day-12 batch review', status: 'open', assignee: 'jundi', target: { type: 'project', id: 'core' }, estimate: 4, due: '2026-11-27', priority: 'High' },
]
