// Change requests against running projects (mock). impact = extra man-days.
// flows / steps / details come from the CR Excel template (src/lib/crWorkbook.js); CR-019 has them filled.
import { CR019_AFTER, CR019_BEFORE, CR019_DETAILS, CR019_STEPS } from './crFlows.js'

export const CR_STATUS = {
  draft: { label: 'Draft', tone: 'neutral' },
  review: { label: 'In review', tone: 'info' },
  approved: { label: 'Approved', tone: 'positive' },
  rejected: { label: 'Rejected', tone: 'danger' },
  delivered: { label: 'Delivered', tone: 'accent' },
}

// How a process step changes between the Before and After flow.
export const CHANGE_TYPES = {
  unchanged: { label: 'Unchanged', tone: 'neutral' },
  changed: { label: 'Changed', tone: 'warning' },
  new: { label: 'New', tone: 'positive' },
  removed: { label: 'Removed', tone: 'danger' },
}

export const CHANGE_REQUESTS = [
  {
    id: 'CR-020', title: 'Add 4 new log sources to SIEM', projectId: 'siem', status: 'draft', impact: 10, billable: false,
    requestedBy: 'Internal — Security', date: '2026-11-25',
    reason: 'Two new cloud workloads go live in January and must be monitored from day one.',
    history: [{ date: '2026-11-25', step: 'Drafted by Jundi' }],
  },
  {
    id: 'CR-019', title: 'WhatsApp channel for case intake', projectId: 'crm', status: 'review', impact: 18, billable: true,
    requestedBy: 'PT Arunika Finance — Sales Ops', date: '2026-11-20',
    reason: 'Customers already contact the branch by WhatsApp; cases are re-typed by hand today.',
    history: [{ date: '2026-11-20', step: 'Submitted by client' }, { date: '2026-11-22', step: 'Impact analysis by Jundi: 18 md' }, { date: '2026-11-24', step: 'Sent to client for approval' }],
    details: CR019_DETAILS,
    flows: { before: CR019_BEFORE, after: CR019_AFTER },
    steps: CR019_STEPS,
  },
  {
    id: 'CR-018', title: 'Extra reconciliation report for parallel run', projectId: 'core', status: 'approved', impact: 12, billable: true,
    requestedBy: 'Bank Mandala — Finance', date: '2026-11-12',
    reason: 'Finance needs daily GL vs. subledger reconciliation while both systems run.',
    history: [{ date: '2026-11-12', step: 'Submitted by client' }, { date: '2026-11-14', step: 'Impact analysis: 12 md' }, { date: '2026-11-18', step: 'Approved by client steering committee' }],
  },
  {
    id: 'CR-016', title: 'Overtime rule for shift workers', projectId: 'hrms', status: 'rejected', impact: 6, billable: false,
    requestedBy: 'PT Nusantara Retail — HR', date: '2026-11-04',
    reason: 'Rule is already covered by the standard overtime policy configuration.',
    history: [{ date: '2026-11-04', step: 'Submitted by client' }, { date: '2026-11-06', step: 'Rejected: covered by configuration' }],
  },
  {
    id: 'CR-015', title: 'ITSM Service Desk Upgrade', projectId: 'itsm', status: 'delivered', impact: 64, billable: true,
    requestedBy: 'Internal — IT Operations', date: '2026-09-21',
    reason: 'Upgrade of the service desk platform raised as a CR on the ITSM contract; now run as a project.',
    history: [{ date: '2026-09-21', step: 'Submitted' }, { date: '2026-09-28', step: 'Approved' }, { date: '2026-10-05', step: 'Converted to project SRV-03' }],
  },
]
