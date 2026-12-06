// Function List (WBS): Project → Module → Function → Sub-function. Mock data shaped like the
// PRD tables `modules` and `functions`; tasks link to a function later.
//
// module:   { id, projectId, name, description, order }
// function: { id, projectId, moduleId, parentId (sub-function) | null, code, name, description,
//             type, complexity, mandays (estimate), pic (team member id), status, progress (%),
//             doc: { kind: 'FSD' | 'UISS' | 'TSD', name, version } | null }  (doc_url once attachments exist)
// A function with sub-functions keeps no figures of its own (mandays and progress are 0): its
// man-days are the sum and its progress the man-day weighted average of its sub-functions. Modules
// and the project roll up the same way (PRD business rule 1, see lib/functionTree.js).

export const FUNCTION_TYPES = ['Screen', 'Report', 'Batch', 'Interface']
export const COMPLEXITIES = ['Low', 'Medium', 'High']
export const FUNCTION_STATUS = {
  'not-started': { label: 'Not started', tone: 'neutral' },
  'in-progress': { label: 'In progress', tone: 'info' },
  'in-review': { label: 'In review', tone: 'warning' },
  done: { label: 'Done', tone: 'positive' },
}

export const MODULES = [
  { id: 'crm-lead', projectId: 'crm', name: 'Lead Management', description: 'Capture, qualify and assign leads from web, WhatsApp and events.', order: 1 },
  { id: 'crm-opp', projectId: 'crm', name: 'Opportunity & Quotation', description: 'Pipeline stages, quotation builder and approval.', order: 2 },
  { id: 'crm-svc', projectId: 'crm', name: 'Customer Service', description: 'Case intake, SLA tracking and escalation.', order: 3 },
  { id: 'crm-rpt', projectId: 'crm', name: 'Reporting & Integration', description: 'Sales reports and ERP / WhatsApp interfaces.', order: 4 },

  { id: 'core-cif', projectId: 'core', name: 'Customer Information File', description: 'Customer master migration and de-duplication.', order: 1 },
  { id: 'core-acc', projectId: 'core', name: 'Accounts & Balances', description: 'Savings, current and term deposit accounts.', order: 2 },
  { id: 'core-eod', projectId: 'core', name: 'End of Day', description: 'Interest accrual, batch posting and parallel-run reconciliation.', order: 3 },

  { id: 'hrm-pay', projectId: 'hrms', name: 'Payroll Engine', description: 'Salary components, tax (PPh 21) and BPJS calculation.', order: 1 },
  { id: 'hrm-ess', projectId: 'hrms', name: 'Employee Self-Service', description: 'Payslip, tax form and claim requests.', order: 2 },
  { id: 'hrm-int', projectId: 'hrms', name: 'Bank & GL Interface', description: 'Salary transfer file and journal to the general ledger.', order: 3 },
]

const fn = (id, projectId, moduleId, code, name, type, complexity, mandays, pic, status, progress, extra = {}) => ({
  id, projectId, moduleId, parentId: null, code, name, description: '', type, complexity, mandays, pic, status, progress, doc: null, ...extra,
})
const doc = (kind, name, version) => ({ kind, name, version })
const sub = (parentId, ...args) => ({ ...fn(...args), parentId })

export const FUNCTIONS = [
  // CRM Revamp Phase 2 · Lead Management
  fn('f-crm-01', 'crm', 'crm-lead', 'CRM-LD-01', 'Lead capture', 'Screen', 'Medium', 0, 'ilham', 'in-progress', 0, { description: 'Lead form for web, WhatsApp and event sources.', doc: doc('FSD', 'FSD CRM Lead Capture.docx', '1.2') }),
  sub('f-crm-01', 'f-crm-01a', 'crm', 'crm-lead', 'CRM-LD-01.1', 'Web lead form', 'Screen', 'Low', 3, 'ilham', 'done', 100),
  sub('f-crm-01', 'f-crm-01b', 'crm', 'crm-lead', 'CRM-LD-01.2', 'WhatsApp lead intake', 'Interface', 'High', 8, 'bayu', 'in-progress', 45),
  sub('f-crm-01', 'f-crm-01c', 'crm', 'crm-lead', 'CRM-LD-01.3', 'Event lead bulk upload', 'Batch', 'Medium', 4, 'bayu', 'not-started', 0),
  fn('f-crm-02', 'crm', 'crm-lead', 'CRM-LD-02', 'Lead scoring & qualification', 'Screen', 'High', 6, 'jundi', 'in-review', 85, { doc: doc('FSD', 'FSD Lead Scoring.docx', '1.0') }),
  fn('f-crm-03', 'crm', 'crm-lead', 'CRM-LD-03', 'Lead assignment rules', 'Batch', 'Medium', 4, 'bayu', 'done', 100, { doc: doc('TSD', 'TSD Assignment Rules.docx', '1.1') }),
  // Opportunity & Quotation
  fn('f-crm-04', 'crm', 'crm-opp', 'CRM-OP-01', 'Pipeline board', 'Screen', 'Medium', 5, 'ilham', 'done', 100, { doc: doc('UISS', 'UISS Pipeline Board.pdf', '2.0') }),
  fn('f-crm-05', 'crm', 'crm-opp', 'CRM-OP-02', 'Quotation builder', 'Screen', 'High', 0, 'ilham', 'in-progress', 0, { doc: doc('FSD', 'FSD Quotation.docx', '0.9') }),
  sub('f-crm-05', 'f-crm-05a', 'crm', 'crm-opp', 'CRM-OP-02.1', 'Product & price list picker', 'Screen', 'Medium', 4, 'ilham', 'done', 100),
  sub('f-crm-05', 'f-crm-05b', 'crm', 'crm-opp', 'CRM-OP-02.2', 'Discount approval flow', 'Screen', 'High', 6, 'bayu', 'in-progress', 30),
  sub('f-crm-05', 'f-crm-05c', 'crm', 'crm-opp', 'CRM-OP-02.3', 'Quotation PDF', 'Report', 'Low', 2, 'ilham', 'not-started', 0),
  fn('f-crm-06', 'crm', 'crm-opp', 'CRM-OP-03', 'Win / loss analysis', 'Report', 'Low', 2, 'jundi', 'not-started', 0),
  // Customer Service
  fn('f-crm-07', 'crm', 'crm-svc', 'CRM-CS-01', 'Case intake & routing', 'Screen', 'Medium', 5, 'ilham', 'in-progress', 60, { doc: doc('FSD', 'FSD Case Intake.docx', '1.0') }),
  fn('f-crm-08', 'crm', 'crm-svc', 'CRM-CS-02', 'SLA timer & escalation', 'Batch', 'High', 6, 'bayu', 'in-progress', 20),
  fn('f-crm-09', 'crm', 'crm-svc', 'CRM-CS-03', 'Customer 360 view', 'Screen', 'High', 7, 'ilham', 'not-started', 0),
  // Reporting & Integration
  fn('f-crm-10', 'crm', 'crm-rpt', 'CRM-RI-01', 'Sales performance report', 'Report', 'Medium', 3, 'jundi', 'in-review', 90),
  fn('f-crm-11', 'crm', 'crm-rpt', 'CRM-RI-02', 'ERP customer sync', 'Interface', 'High', 8, 'bayu', 'in-progress', 35, { doc: doc('TSD', 'TSD ERP Customer Sync.docx', '1.3') }),
  fn('f-crm-12', 'crm', 'crm-rpt', 'CRM-RI-03', 'WhatsApp Business API gateway', 'Interface', 'High', 6, 'bayu', 'not-started', 0, { description: 'Blocked: vendor API sandbox not available yet.' }),

  // Core Banking Migration
  fn('f-core-01', 'core', 'core-cif', 'CBM-CIF-01', 'CIF extract & mapping', 'Batch', 'High', 10, 'bayu', 'done', 100, { doc: doc('TSD', 'TSD CIF Migration.docx', '2.1') }),
  fn('f-core-02', 'core', 'core-cif', 'CBM-CIF-02', 'Duplicate customer resolution', 'Screen', 'High', 8, 'ilham', 'in-progress', 55, { doc: doc('FSD', 'FSD Duplicate Resolution.docx', '1.0') }),
  fn('f-core-03', 'core', 'core-cif', 'CBM-CIF-03', 'CIF reconciliation report', 'Report', 'Medium', 4, 'jundi', 'in-progress', 40),
  fn('f-core-04', 'core', 'core-acc', 'CBM-ACC-01', 'Account migration', 'Batch', 'High', 0, 'bayu', 'in-progress', 0, { doc: doc('TSD', 'TSD Account Migration.docx', '1.4') }),
  sub('f-core-04', 'f-core-04a', 'core', 'core-acc', 'CBM-ACC-01.1', 'Savings accounts', 'Batch', 'Medium', 6, 'bayu', 'done', 100),
  sub('f-core-04', 'f-core-04b', 'core', 'core-acc', 'CBM-ACC-01.2', 'Current accounts', 'Batch', 'Medium', 6, 'bayu', 'in-progress', 50),
  sub('f-core-04', 'f-core-04c', 'core', 'core-acc', 'CBM-ACC-01.3', 'Term deposits', 'Batch', 'High', 8, 'bayu', 'not-started', 0),
  fn('f-core-05', 'core', 'core-acc', 'CBM-ACC-02', 'Balance inquiry screen', 'Screen', 'Low', 3, 'ilham', 'done', 100),
  fn('f-core-06', 'core', 'core-eod', 'CBM-EOD-01', 'Interest accrual', 'Batch', 'High', 9, 'bayu', 'in-progress', 30, { doc: doc('FSD', 'FSD Interest Accrual.docx', '1.1') }),
  fn('f-core-07', 'core', 'core-eod', 'CBM-EOD-02', 'Parallel-run reconciliation', 'Report', 'High', 7, 'jundi', 'in-progress', 25),
  fn('f-core-08', 'core', 'core-eod', 'CBM-EOD-03', 'GL posting interface', 'Interface', 'High', 8, 'bayu', 'not-started', 0),

  // HRMS Phase 2 — Payroll
  fn('f-hrm-01', 'hrms', 'hrm-pay', 'HRM-PAY-01', 'Salary components setup', 'Screen', 'Medium', 4, 'ilham', 'done', 100, { doc: doc('FSD', 'FSD Salary Components.docx', '1.0') }),
  fn('f-hrm-02', 'hrms', 'hrm-pay', 'HRM-PAY-02', 'PPh 21 calculation', 'Batch', 'High', 7, 'bayu', 'done', 100, { doc: doc('FSD', 'FSD PPh 21.docx', '1.2') }),
  fn('f-hrm-03', 'hrms', 'hrm-pay', 'HRM-PAY-03', 'BPJS contribution', 'Batch', 'Medium', 4, 'bayu', 'in-review', 90),
  fn('f-hrm-04', 'hrms', 'hrm-pay', 'HRM-PAY-04', 'Payroll run & lock', 'Batch', 'High', 6, 'bayu', 'in-progress', 70),
  fn('f-hrm-05', 'hrms', 'hrm-ess', 'HRM-ESS-01', 'Payslip view & download', 'Screen', 'Low', 3, 'ilham', 'done', 100, { doc: doc('UISS', 'UISS Payslip.pdf', '1.0') }),
  fn('f-hrm-06', 'hrms', 'hrm-ess', 'HRM-ESS-02', 'Form 1721-A1 (annual tax)', 'Report', 'Medium', 3, 'jundi', 'in-progress', 60),
  fn('f-hrm-07', 'hrms', 'hrm-ess', 'HRM-ESS-03', 'Claim request', 'Screen', 'Medium', 5, 'ilham', 'in-progress', 50),
  fn('f-hrm-08', 'hrms', 'hrm-int', 'HRM-INT-01', 'Bank salary transfer file', 'Interface', 'Medium', 4, 'bayu', 'in-review', 80, { doc: doc('TSD', 'TSD Bank Transfer File.docx', '1.1') }),
  fn('f-hrm-09', 'hrms', 'hrm-int', 'HRM-INT-02', 'Payroll journal to GL', 'Interface', 'High', 5, 'bayu', 'in-progress', 40),
]
