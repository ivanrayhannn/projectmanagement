// Mock portfolio data for the Project & Portfolio Dashboard.
// Front-end only: replace with API responses when the backend is built.

export const REPORTING_PERIOD = 'Week 48 · 23–27 Nov 2026 · WIB'

// Project Management groups projects by how the work was commissioned.
export const PROJECT_CATEGORIES = {
  'after-order': { label: 'DX After Order', short: 'After Order', tone: 'info', hint: 'PO received, delivery under contract' },
  'before-order': { label: 'DX Before Order', short: 'Before Order', tone: 'warning', hint: 'Work started ahead of the PO, from presales' },
  cr: { label: 'CR / Change Request', short: 'CR', tone: 'brand', hint: 'Delivered as an approved change request' },
}

// S-curve periods (weeks) and the index of the current week.
export const PERIODS = ['W01', 'W02', 'W03', 'W04', 'W05', 'W06', 'W07', 'W08', 'W09', 'W10']
export const TODAY_INDEX = 7

/**
 * plan / actual: cumulative % complete at the current week.
 * scurve: actual cumulative % per period (PERIODS).
 * category: see PROJECT_CATEGORIES. start / target: ISO dates. recovery: actions for off-track projects.
 */
export const PROJECTS = [
  {
    id: 'crm',
    code: 'CRM-P2',
    name: 'CRM Revamp Phase 2',
    method: 'Agile',
    category: 'after-order',
    start: '2026-06-01',
    status: 'at-risk',
    plan: 48,
    actual: 41,
    tasks: 214,
    overdue: 12,
    pic: 'Rangga Aditama',
    target: '2027-01-29',
    note: 'SIT started 5 days late; 3 integration tasks blocked by vendor API sandbox.',
    scurve: [0, 1, 5, 10, 15, 22, 28, 34, 41, 47],
    recovery: [
      'Escalate vendor sandbox access with procurement by 28 Nov',
      'Run SIT on mocked endpoints for the 3 blocked flows',
      'Add Ardy (QA) to the squad for two sprints',
    ],
  },
  {
    id: 'core',
    code: 'CBM-01',
    name: 'Core Banking Migration',
    method: 'Waterfall',
    category: 'after-order',
    start: '2026-04-06',
    status: 'delayed',
    plan: 62,
    actual: 49,
    tasks: 386,
    overdue: 27,
    pic: 'Siti Nurhaliza',
    target: '2027-06-14',
    note: 'Batch migration caught in parallel run. 27 overdue tasks across Development.',
    scurve: [0, 3, 8, 14, 21, 30, 38, 46, 55, 62],
    recovery: [
      'Split batch migration into 3 waves, first wave 9 Des',
      'Daily parallel-run triage at 08:30 with Finance',
      'Freeze non-critical CRs until parallel run passes',
    ],
  },
  {
    id: 'hrms',
    code: 'HRM-02',
    name: 'HRMS Phase 2 — Payroll',
    method: 'Waterfall',
    category: 'after-order',
    start: '2026-05-04',
    status: 'on-track',
    plan: 71,
    actual: 73,
    tasks: 142,
    overdue: 3,
    pic: 'Bayu Prakoso',
    target: '2026-12-18',
    note: 'On track. UAT cycle 1 finished with 4 minor defects left.',
    scurve: [0, 6, 12, 19, 27, 35, 44, 53, 62, 71],
  },
  {
    id: 'edi',
    code: 'EDI-05',
    name: 'Vendor EDI Gateway',
    method: 'Agile',
    category: 'before-order',
    start: '2026-09-07',
    status: 'at-risk',
    plan: 34,
    actual: 26,
    tasks: 96,
    overdue: 9,
    pic: 'Dewi Larasati',
    target: '2027-02-26',
    note: 'Sprint 6 carries 9 overdue stories; vendor capacity at 108%.',
    scurve: [0, 2, 6, 11, 16, 21, 26, 31, 39, 47],
    recovery: [
      'Ask vendor for 2 extra engineers until sprint 8',
      'Move 9 overdue stories to sprint 7 with re-estimates',
      'Keep scope frozen until the PO is signed',
    ],
  },
  {
    id: 'siem',
    code: 'SEC-11',
    name: 'SIEM & SOC Automation',
    method: 'Waterfall',
    category: 'after-order',
    start: '2026-03-02',
    status: 'on-track',
    plan: 55,
    actual: 57,
    tasks: 168,
    overdue: 2,
    pic: 'Fajar Maulana',
    target: '2026-12-11',
    note: 'Ahead of plan. Playbook automation moved to UAT two weeks early.',
    scurve: [0, 4, 9, 15, 22, 30, 37, 45, 55, 63],
  },
  {
    id: 'datawh',
    code: 'DWH-08',
    name: 'Data Warehouse Consolidation',
    method: 'Waterfall',
    category: 'before-order',
    start: '2026-08-17',
    status: 'at-risk',
    plan: 44,
    actual: 37,
    tasks: 233,
    overdue: 14,
    pic: 'Ayu Prameswari',
    target: '2027-03-26',
    note: 'Source system extract rules pending sign-off from Finance.',
    scurve: [0, 1, 5, 10, 16, 24, 31, 37, 44, 51],
    recovery: [
      'Workshop with Finance on extract rules (25 Nov, done)',
      'Sign-off on rules by 2 Des, else re-baseline',
      'Start extract development on approved sources only',
    ],
  },
  {
    id: 'itsm',
    code: 'SRV-03',
    name: 'ITSM Service Desk Upgrade',
    method: 'Agile',
    category: 'cr',
    start: '2026-10-05',
    status: 'on-track',
    plan: 78,
    actual: 80,
    tasks: 118,
    overdue: 1,
    pic: 'Hendra Wijaya',
    target: '2027-01-08',
    note: 'Hypercare staffing plan is ready for approval.',
    scurve: [0, 7, 15, 24, 34, 45, 56, 66, 78, 88],
  },
]

export const MILESTONES = [
  { date: '2026-12-03', name: 'SIT cycle 2 close', project: 'CRM Revamp Phase 2', status: 'at-risk' },
  { date: '2026-12-09', name: 'Parallel run wave 1', project: 'Core Banking Migration', status: 'delayed' },
  { date: '2026-12-11', name: 'Target go-live', project: 'SIEM & SOC Automation', status: 'on-track' },
  { date: '2026-12-18', name: 'Target go-live', project: 'HRMS Phase 2 — Payroll', status: 'on-track' },
]

// Headline KPI figures shown as-is in the KPI row (plan vs actual is derived from PROJECTS).
export const KPI = {
  tasks: { value: '1,357', delta: '+64 this week', foot: 'Across 7 projects · 812 done', donePct: 60 },
  overdue: {
    value: '68',
    delta: '+11 wk/wk',
    foot: '5% of open tasks · oldest 19 days',
    hotspots: [
      { count: 27, label: 'Core Banking', tone: 'var(--color-danger)', icon: 'octagon-alert' },
      { count: 14, label: 'Data Warehouse', tone: 'var(--color-warning)' },
    ],
  },
  manpower: {
    value: '92',
    delta: '+5 pts',
    foot: '146 of 158 people assigned',
    // Share of people by load band: healthy / stretched / overloaded.
    bands: [
      { share: 62, tone: 'var(--color-positive)' },
      { share: 24, tone: 'var(--color-warning)' },
      { share: 14, tone: 'var(--color-danger)' },
    ],
  },
}
