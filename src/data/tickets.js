// Freshdesk tickets imported from CSV exports (mock).
// link: what the ticket was routed to — a project, a maintenance agreement (MA) or presales.
export const TICKET_STATUS = {
  open: { label: 'Open', tone: 'info' },
  pending: { label: 'Pending', tone: 'warning' },
  resolved: { label: 'Resolved', tone: 'positive' },
  closed: { label: 'Closed', tone: 'neutral' },
}

export const TICKETS = [
  { id: 'FD-48231', subject: 'Payroll slip not generated for contract staff', company: 'PT Nusantara Retail', type: 'Incident', priority: 'Urgent', status: 'open', created: '2026-11-26', link: { type: 'ma', id: 'MA-2026-04' }, taskId: 'TSK-212' },
  { id: 'FD-48219', subject: 'Request: add depot filter to fleet dashboard', company: 'PT Sinar Logistik', type: 'Service request', priority: 'Medium', status: 'open', created: '2026-11-25', link: { type: 'ma', id: 'MA-2026-07' }, taskId: 'TSK-209' },
  { id: 'FD-48204', subject: 'Teller cash position mismatch after EOD batch', company: 'Bank Mandala', type: 'Incident', priority: 'High', status: 'pending', created: '2026-11-24', link: { type: 'ma', id: 'MA-2026-02' }, taskId: 'TSK-205' },
  { id: 'FD-48197', subject: 'Order confirmed — CRM WhatsApp channel', company: 'PT Arunika Finance', type: 'Order', priority: 'Medium', status: 'resolved', created: '2026-11-22', link: { type: 'project', id: 'crm' }, orderConfirmed: true },
  { id: 'FD-48188', subject: 'Branch printer driver rollout — Bandung', company: 'Bank Mandala', type: 'Service request', priority: 'Low', status: 'pending', created: '2026-11-21', link: { type: 'ma', id: 'MA-2026-05' }, taskId: 'TSK-207' },
  { id: 'FD-48172', subject: 'Interest in warehouse mobile scanner', company: 'PT Nusantara Retail', type: 'Inquiry', priority: 'Low', status: 'open', created: '2026-11-20', link: { type: 'presales', id: 'PS-043' } },
  { id: 'FD-48166', subject: 'SIEM false positives on VPN login rule', company: 'Internal — Security', type: 'Incident', priority: 'High', status: 'resolved', created: '2026-11-19', link: { type: 'project', id: 'siem' }, taskId: 'TSK-203' },
  { id: 'FD-48151', subject: 'Hypercare: overtime calculation for shift B', company: 'PT Nusantara Retail', type: 'Incident', priority: 'Medium', status: 'closed', created: '2026-11-17', link: { type: 'ma', id: 'MA-2026-04' } },
  { id: 'FD-48139', subject: 'EDI 856 ASN rejected by vendor gateway', company: 'Bank Mandala', type: 'Incident', priority: 'High', status: 'open', created: '2026-11-16', link: { type: 'project', id: 'edi' }, taskId: 'TSK-210' },
]

export const IMPORT_BATCHES = [
  { file: 'freshdesk-export-2026-11-25.csv', at: '2026-11-25', by: 'jundi', rows: 42, imported: 39, duplicates: 3 },
  { file: 'freshdesk-export-2026-11-18.csv', at: '2026-11-18', by: 'jundi', rows: 57, imported: 57, duplicates: 0 },
  { file: 'freshdesk-export-2026-11-11.csv', at: '2026-11-11', by: 'rangga', rows: 35, imported: 33, duplicates: 2 },
]
