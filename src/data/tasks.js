// Tickets and tasks on the shared board (mock). A task belongs to a project or an MA and may come from a Freshdesk ticket.
export const TASK_STATUSES = [
  { id: 'open', label: 'Open', tone: 'info' },
  { id: 'progress', label: 'On Progress', tone: 'warning' },
  { id: 'pending', label: 'Pending', tone: 'danger' },
  { id: 'done', label: 'Done', tone: 'positive' },
]

// Issue types of Module 8. A task without `type` is a plain Task.
export const ISSUE_TYPES = [
  { id: 'epic', label: 'Epic', icon: 'zap' },
  { id: 'story', label: 'Story', icon: 'notebook-pen' },
  { id: 'task', label: 'Task', icon: 'square-check' },
  { id: 'subtask', label: 'Sub-task', icon: 'list-checks' },
  { id: 'bug', label: 'Bug', icon: 'bug' },
  { id: 'cr', label: 'Change Request', icon: 'file-diff' },
]

// Acceptance criteria as checklist items; an older plain-text criterion reads as not met yet.
export const acceptanceOf = task =>
  (task.acceptance ?? []).map((item, i) => (typeof item === 'string' ? { id: `${task.id}-ac-${i}`, text: item, done: false } : item))

export const issueType = task => ISSUE_TYPES.find(t => t.id === task.type) ?? ISSUE_TYPES[2]

// Linked issue kinds, read from the task that holds the link. Each link is stored on both issues,
// the other side with the INVERSE kind (A blocks B ⇔ B is blocked by A).
export const LINK_TYPES = {
  blockedBy: 'Is blocked by',
  blocks: 'Blocks',
  relates: 'Relates to',
  duplicates: 'Duplicates',
  duplicatedBy: 'Is duplicated by',
}

export const LINK_INVERSE = {
  blocks: 'blockedBy',
  blockedBy: 'blocks',
  relates: 'relates',
  duplicates: 'duplicatedBy',
  duplicatedBy: 'duplicates',
}

// Optional issue fields: type, reporter, description (Markdown subset), acceptance ({ id, text, done }),
// links ({ type, id }),
// attachments ({ name, kind }), comments ({ id, by, at, text }), history ({ at, by, text }), sprint.
export const TASKS = [
  {
    id: 'TSK-212', title: 'Fix payroll slip job for contract staff', status: 'open', assignee: 'bayu', target: { type: 'ma', id: 'MA-2026-04' }, ticketId: 'FD-48231', estimate: 6, due: '2026-11-27', priority: 'Urgent',
    type: 'bug',
    description: 'The monthly slip job skips staff on a contract that started mid-month, so they get no payslip by email.',
    acceptance: [
      { id: 'ac-212-1', text: 'Contract staff who joined mid-month receive their slip in the same run', done: false },
      { id: 'ac-212-2', text: 'The job log lists every skipped employee with a reason', done: false },
    ],
  },
  {
    id: 'TSK-211', title: 'SIT script: WhatsApp case intake (draft CR)', status: 'open', assignee: 'ardy', target: { type: 'project', id: 'crm' }, estimate: 8, due: '2026-12-02', priority: 'Medium',
    type: 'task', reporter: 'jundi',
    description: 'Write the SIT script for cases that arrive through **WhatsApp**, following the draft change request. Cover:\n\n- intake of a new case from a known customer number\n- auto-assignment to an agent by queue\n- the reply back to the customer in the same chat',
    acceptance: [
      { id: 'ac-211-1', text: 'Each step names the expected result and the test data', done: true },
      { id: 'ac-211-2', text: 'Negative cases cover an unknown phone number and a closed case', done: false },
      { id: 'ac-211-3', text: 'The script is reviewed by the BA before SIT cycle 2', done: false },
    ],
    links: [{ type: 'blockedBy', id: 'TSK-206' }],
    attachments: [{ name: 'CR-WhatsApp-intake-draft.pdf', kind: 'PDF' }],
  },
  {
    id: 'TSK-214', title: 'ASN rejected by vendor when a carton count is zero', status: 'open', assignee: 'bayu', target: { type: 'project', id: 'edi' }, estimate: 3, due: '2026-11-27', priority: 'Urgent',
    type: 'bug', reporter: 'ardy',
    description: 'The vendor gateway rejects an 856 whose pack level has a carton count of 0. Found while testing the segment map in TSK-210.',
    links: [{ type: 'relates', id: 'TSK-210' }],
  },
  {
    id: 'TSK-213', title: 'Map HL loop levels (shipment, order, pack)', status: 'progress', assignee: 'bayu', target: { type: 'project', id: 'edi' }, estimate: 4, due: '2026-11-27', priority: 'High',
    type: 'subtask', parentId: 'TSK-210',
  },
  {
    id: 'TSK-210', title: 'Map EDI 856 ASN segments to vendor spec', status: 'progress', assignee: 'bayu', target: { type: 'project', id: 'edi' }, ticketId: 'FD-48139', estimate: 12, due: '2026-11-28', priority: 'High',
    links: [{ type: 'relates', id: 'TSK-214' }],
  },
  { id: 'TSK-209', title: 'Depot filter on fleet dashboard', status: 'progress', assignee: 'ilham', target: { type: 'ma', id: 'MA-2026-07' }, ticketId: 'FD-48219', estimate: 5, due: '2026-11-29', priority: 'Medium' },
  { id: 'TSK-208', title: 'BRD: data warehouse source extract rules', status: 'progress', assignee: 'jundi', target: { type: 'project', id: 'datawh' }, estimate: 16, due: '2026-12-01', priority: 'High' },
  { id: 'TSK-207', title: 'Printer driver rollout — Bandung branches', status: 'pending', assignee: 'ardy', target: { type: 'ma', id: 'MA-2026-05' }, ticketId: 'FD-48188', estimate: 4, due: '2026-11-30', priority: 'Low', blocker: 'Waiting for branch visit schedule' },
  {
    id: 'TSK-206', title: 'Vendor API sandbox access for CRM SIT', status: 'pending', assignee: 'rangga', target: { type: 'project', id: 'crm' }, estimate: 2, due: '2026-11-28', priority: 'High', blocker: 'Vendor procurement approval',
    type: 'task', reporter: 'ardy',
    description: 'SIT needs the vendor sandbox for the WhatsApp channel. Access waits on the procurement approval of the vendor contract.',
    links: [{ type: 'blocks', id: 'TSK-211' }],
    comments: [{ id: 'c-206-1', by: 'ardy', at: '2026-11-25', text: 'SIT cycle 2 starts on 7 Dec; without the sandbox the WhatsApp scripts cannot run.' }],
    history: [
      { at: '2026-11-20T09:12', by: 'ardy', kind: 'status', text: 'Created as Open' },
      { at: '2026-11-20T09:14', by: 'ardy', kind: 'field', text: 'Assignee Ardy Saputra → Rangga Aditama' },
      { at: '2026-11-24T15:40', by: 'rangga', kind: 'status', text: 'Status Open → Pending (waiting for: Vendor procurement approval)' },
      { at: '2026-11-25T10:05', by: 'ardy', kind: 'comment', text: 'Commented' },
    ],
  },
  { id: 'TSK-205', title: 'Investigate teller cash position mismatch', status: 'progress', assignee: 'bayu', target: { type: 'ma', id: 'MA-2026-02' }, ticketId: 'FD-48204', estimate: 8, due: '2026-11-27', priority: 'High' },
  { id: 'TSK-204', title: 'UAT scenario pack — payroll cycle 2', status: 'progress', assignee: 'ardy', target: { type: 'project', id: 'hrms' }, estimate: 10, due: '2026-12-04', priority: 'Medium' },
  { id: 'TSK-203', title: 'Tune VPN login rule thresholds', status: 'done', assignee: 'ilham', target: { type: 'project', id: 'siem' }, ticketId: 'FD-48166', estimate: 4, due: '2026-11-21', priority: 'High' },
  { id: 'TSK-202', title: 'Reconciliation report spec (CR-018)', status: 'done', assignee: 'jundi', target: { type: 'project', id: 'core' }, estimate: 6, due: '2026-11-20', priority: 'Medium' },
  { id: 'TSK-201', title: 'Hypercare roster for ITSM go-live', status: 'done', assignee: 'rangga', target: { type: 'project', id: 'itsm' }, estimate: 3, due: '2026-11-19', priority: 'Low' },
  { id: 'TSK-200', title: 'Service catalogue screens — ITSM portal', status: 'open', assignee: 'ilham', target: { type: 'project', id: 'itsm' }, estimate: 14, due: '2026-12-05', priority: 'Medium' },
  { id: 'TSK-199', title: 'Parallel run day-12 batch review', status: 'open', assignee: 'jundi', target: { type: 'project', id: 'core' }, estimate: 4, due: '2026-11-27', priority: 'High' },
]
