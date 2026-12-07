// Tickets and tasks on the shared board (mock). A task belongs to a project or an MA and may come from a Freshdesk ticket.
// `functionId` links a project task to a function of the Function List, and through it to a module.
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
    id: 'TSK-212', title: 'Fix payroll slip job for contract staff', status: 'open', assignee: 'bayu', target: { type: 'ma', id: 'MA-2026-04' }, ticketId: 'FD-48231', estimate: 6, due: '2026-11-27', priority: 'Urgent', labels: ['Payroll', 'Hotfix'],
    type: 'bug',
    description: 'The monthly slip job skips staff on a contract that started mid-month, so they get no payslip by email.',
    acceptance: [
      { id: 'ac-212-1', text: 'Contract staff who joined mid-month receive their slip in the same run', done: false },
      { id: 'ac-212-2', text: 'The job log lists every skipped employee with a reason', done: false },
    ],
  },
  {
    id: 'TSK-211', title: 'SIT script: WhatsApp case intake (draft CR)', status: 'open', assignee: 'ardy', target: { type: 'project', id: 'crm' }, estimate: 8, due: '2026-12-02', priority: 'Medium', labels: ['SIT', 'WhatsApp'], functionId: 'f-crm-07',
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
    id: 'TSK-214', title: 'ASN rejected by vendor when a carton count is zero', status: 'open', assignee: 'bayu', target: { type: 'project', id: 'edi' }, sprint: 'SPR-EDI-6', points: 2, rank: 3, estimate: 3, due: '2026-11-27', priority: 'Urgent', labels: ['EDI', 'Vendor'],
    type: 'bug', reporter: 'ardy',
    description: 'The vendor gateway rejects an 856 whose pack level has a carton count of 0. Found while testing the segment map in TSK-210.',
    links: [{ type: 'relates', id: 'TSK-210' }],
    history: [
      { at: '2026-11-24T10:20', by: 'rangga', kind: 'field', text: 'Sprint Backlog → Sprint 6' },
    ],
  },
  {
    id: 'TSK-213', title: 'Map HL loop levels (shipment, order, pack)', status: 'progress', assignee: 'bayu', target: { type: 'project', id: 'edi' }, sprint: 'SPR-EDI-6', estimate: 4, due: '2026-11-27', priority: 'High', labels: ['EDI'],
    type: 'subtask', parentId: 'TSK-210',
  },
  {
    id: 'TSK-210', title: 'Map EDI 856 ASN segments to vendor spec', status: 'progress', assignee: 'bayu', target: { type: 'project', id: 'edi' }, sprint: 'SPR-EDI-6', points: 8, rank: 1, ticketId: 'FD-48139', estimate: 12, due: '2026-11-28', priority: 'High', labels: ['EDI', 'Vendor'],
    type: 'task', reporter: 'jundi',
    links: [{ type: 'relates', id: 'TSK-214' }],
    acceptance: [
      { id: 'ac-210-1', text: 'BSN, HL and LIN segments match the vendor spec v4', done: true },
      { id: 'ac-210-2', text: 'A test 856 passes the vendor gateway validator', done: false },
    ],
    attachments: [
      { name: 'vendor-856-spec-v4.pdf', kind: 'PDF', by: 'bayu', at: '2026-11-17' },
      { name: 'test-856-zero-carton.pdf', kind: 'PDF', by: 'bayu', at: '2026-11-26' },
    ],
    // A longer history, so the timeline's filters and paging have something to show.
    history: [
      { at: '2026-11-16T10:02', by: 'jundi', kind: 'status', text: 'Created as Open from Freshdesk ticket FD-48139' },
      { at: '2026-11-16T10:04', by: 'jundi', kind: 'field', text: 'Assignee Jundi Aulia → Bayu Prakoso' },
      { at: '2026-11-16T10:05', by: 'jundi', kind: 'field', text: 'Priority Medium → High' },
      { at: '2026-11-16T10:06', by: 'jundi', kind: 'description', text: 'Description added' },
      { at: '2026-11-17T09:20', by: 'rangga', kind: 'field', text: 'Estimate 8 h → 10 h' },
      { at: '2026-11-17T09:21', by: 'rangga', kind: 'field', text: 'Due date 26 Nov 2026 → 27 Nov 2026' },
      { at: '2026-11-17T13:45', by: 'bayu', kind: 'attachment', text: 'Attached vendor-856-spec-v4.pdf' },
      { at: '2026-11-18T08:55', by: 'bayu', kind: 'status', text: 'Status Open → On Progress' },
      { at: '2026-11-18T11:30', by: 'jundi', kind: 'criteria', text: 'Criterion added: BSN, HL and LIN segments match the vendor spec v4' },
      { at: '2026-11-18T11:31', by: 'jundi', kind: 'criteria', text: 'Criterion added: A test 856 passes the vendor gateway validator' },
      { at: '2026-11-21T15:15', by: 'rangga', kind: 'field', text: 'Estimate 10 h → 12 h' },
      { at: '2026-11-21T15:16', by: 'rangga', kind: 'field', text: 'Due date 27 Nov 2026 → 28 Nov 2026' },
      { at: '2026-11-24T17:30', by: 'bayu', kind: 'work', text: 'Logged 6 h for Bayu Prakoso: ASN segment mapping, 60% done' },
      { at: '2026-11-25T09:10', by: 'ardy', kind: 'link', text: 'Linked: relates to TSK-214' },
      { at: '2026-11-25T14:00', by: 'rangga', kind: 'refused', text: 'Done refused: 1 sub-task is still open (TSK-213) and 1 Urgent bug is not fixed (TSK-214)' },
      { at: '2026-11-26T08:45', by: 'bayu', kind: 'attachment', text: 'Attached test-856-zero-carton.pdf' },
      { at: '2026-11-26T09:05', by: 'jundi', kind: 'criteria', text: 'Criterion met: BSN, HL and LIN segments match the vendor spec v4' },
    ],
  },
  { id: 'TSK-209', title: 'Depot filter on fleet dashboard', status: 'progress', assignee: 'ilham', target: { type: 'ma', id: 'MA-2026-07' }, ticketId: 'FD-48219', estimate: 5, due: '2026-11-29', priority: 'Medium', labels: ['Dashboard'] },
  { id: 'TSK-208', title: 'BRD: data warehouse source extract rules', status: 'progress', assignee: 'jundi', target: { type: 'project', id: 'datawh' }, estimate: 16, due: '2026-12-01', priority: 'High', labels: ['BRD'] },
  { id: 'TSK-207', title: 'Printer driver rollout — Bandung branches', status: 'pending', assignee: 'ardy', target: { type: 'ma', id: 'MA-2026-05' }, ticketId: 'FD-48188', estimate: 4, due: '2026-11-30', priority: 'Low', labels: ['On-site'], blocker: 'Waiting for branch visit schedule' },
  {
    id: 'TSK-206', title: 'Vendor API sandbox access for CRM SIT', status: 'pending', assignee: 'rangga', target: { type: 'project', id: 'crm' }, estimate: 2, due: '2026-11-28', priority: 'High', labels: ['SIT', 'Vendor'], functionId: 'f-crm-12', blocker: 'Vendor procurement approval',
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
  { id: 'TSK-205', title: 'Investigate teller cash position mismatch', status: 'progress', assignee: 'bayu', target: { type: 'ma', id: 'MA-2026-02' }, ticketId: 'FD-48204', estimate: 8, due: '2026-11-27', priority: 'High', labels: ['Investigation'] },
  { id: 'TSK-204', title: 'UAT scenario pack — payroll cycle 2', status: 'progress', assignee: 'ardy', target: { type: 'project', id: 'hrms' }, estimate: 10, due: '2026-12-04', priority: 'Medium', labels: ['UAT', 'Payroll'], functionId: 'f-hrm-04' },
  { id: 'TSK-203', title: 'Tune VPN login rule thresholds', status: 'done', assignee: 'ilham', target: { type: 'project', id: 'siem' }, ticketId: 'FD-48166', estimate: 4, due: '2026-11-21', priority: 'High', labels: ['Security'] },
  { id: 'TSK-202', title: 'Reconciliation report spec (CR-018)', status: 'done', assignee: 'jundi', target: { type: 'project', id: 'core' }, estimate: 6, due: '2026-11-20', priority: 'Medium', labels: ['CR'], functionId: 'f-core-07' },
  { id: 'TSK-201', title: 'Hypercare roster for ITSM go-live', status: 'done', assignee: 'rangga', target: { type: 'project', id: 'itsm' }, estimate: 3, due: '2026-11-19', priority: 'Low', labels: ['Hypercare'] },
  { id: 'TSK-200', title: 'Service catalogue screens — ITSM portal', status: 'open', assignee: 'ilham', target: { type: 'project', id: 'itsm' }, estimate: 14, due: '2026-12-05', priority: 'Medium', labels: ['UI'] },
  { id: 'TSK-199', title: 'Parallel run day-12 batch review', status: 'open', assignee: 'jundi', target: { type: 'project', id: 'core' }, estimate: 4, due: '2026-11-27', priority: 'High', labels: ['Parallel run'], functionId: 'f-core-07' },
  // Backlog & Sprint (Module 7) items of the Vendor EDI Gateway: sprint 6 is running, sprint 7 is planned,
  // the rest wait in the backlog in rank order.
  { id: 'TSK-215', title: 'ASN batch upload from the warehouse system', status: 'progress', assignee: 'ilham', target: { type: 'project', id: 'edi' }, estimate: 10, due: '2026-11-27', priority: 'High', labels: ['EDI', 'ASN'], type: 'story', reporter: 'jundi', sprint: 'SPR-EDI-6', points: 5, rank: 2 },
  { id: 'TSK-216', title: 'Show ASN status per shipment to the vendor', status: 'open', assignee: 'ilham', target: { type: 'project', id: 'edi' }, estimate: 8, due: '2026-11-27', priority: 'Medium', labels: ['EDI', 'UI'], type: 'story', reporter: 'jundi', sprint: 'SPR-EDI-6', points: 3, rank: 4 },
  { id: 'TSK-217', title: 'SIT: ASN round trip with the vendor sandbox', status: 'open', assignee: 'ardy', target: { type: 'project', id: 'edi' }, estimate: 6, due: '2026-11-27', priority: 'High', labels: ['EDI', 'SIT'], type: 'task', reporter: 'rangga', sprint: 'SPR-EDI-6', points: 3, rank: 5 },
  { id: 'TSK-218', title: 'Purchase order lookup by vendor PO number', status: 'done', assignee: 'bayu', target: { type: 'project', id: 'edi' }, estimate: 6, due: '2026-11-20', priority: 'Medium', labels: ['EDI'], type: 'story', reporter: 'jundi', sprint: 'SPR-EDI-6', points: 3, rank: 6, doneAt: '2026-11-20' },
  { id: 'TSK-219', title: 'Resend a failed ASN from the error queue', status: 'done', assignee: 'ilham', target: { type: 'project', id: 'edi' }, estimate: 5, due: '2026-11-19', priority: 'Medium', labels: ['EDI'], type: 'story', reporter: 'jundi', sprint: 'SPR-EDI-6', points: 2, rank: 7, doneAt: '2026-11-19' },
  { id: 'TSK-220', title: 'Draft invoice 810 from a shipped ASN', status: 'open', assignee: 'bayu', target: { type: 'project', id: 'edi' }, estimate: 14, due: '2026-12-11', priority: 'High', labels: ['EDI', 'Invoice'], type: 'story', reporter: 'jundi', sprint: 'SPR-EDI-7', points: 8, rank: 8 },
  { id: 'TSK-221', title: 'Partner dashboard: documents sent and failed per day', status: 'open', assignee: 'ilham', target: { type: 'project', id: 'edi' }, estimate: 10, due: '2026-12-11', priority: 'Medium', labels: ['EDI', 'Dashboard'], type: 'story', reporter: 'rangga', sprint: 'SPR-EDI-7', points: 5, rank: 9 },
  { id: 'TSK-222', title: 'SIT script: invoice 810 happy path and rejects', status: 'open', assignee: 'ardy', target: { type: 'project', id: 'edi' }, estimate: 6, due: '2026-12-11', priority: 'Medium', labels: ['EDI', 'SIT'], type: 'task', reporter: 'rangga', sprint: 'SPR-EDI-7', points: 3, rank: 10 },
  { id: 'TSK-223', title: 'Vendor gets an email when an ASN is rejected', status: 'open', assignee: 'bayu', target: { type: 'project', id: 'edi' }, estimate: 5, due: '2026-12-18', priority: 'Medium', labels: ['EDI', 'Notification'], type: 'story', reporter: 'jundi', points: 3, rank: 11 },
  { id: 'TSK-224', title: 'Archive EDI documents older than 13 months', status: 'open', assignee: 'bayu', target: { type: 'project', id: 'edi' }, estimate: 8, due: '2026-12-18', priority: 'Low', labels: ['EDI', 'Retention'], type: 'story', reporter: 'rangga', points: 5, rank: 12 },
  { id: 'TSK-225', title: 'Map the 846 inventory advice for the second vendor', status: 'open', assignee: 'jundi', target: { type: 'project', id: 'edi' }, estimate: 12, due: '2026-12-18', priority: 'Medium', labels: ['EDI', 'Vendor'], type: 'story', reporter: 'rangga', points: 8, rank: 13 },
  { id: 'TSK-226', title: 'Retry AS2 sends when the partner is offline', status: 'open', assignee: 'bayu', target: { type: 'project', id: 'edi' }, estimate: 6, due: '2026-12-18', priority: 'High', labels: ['EDI', 'AS2'], type: 'story', reporter: 'jundi', rank: 14 },
  { id: 'TSK-227', title: 'Gateway audit trail export for the vendor audit', status: 'open', assignee: 'jundi', target: { type: 'project', id: 'edi' }, estimate: 4, due: '2026-12-18', priority: 'Low', labels: ['EDI', 'Audit'], type: 'task', reporter: 'rangga', rank: 15 },
]
