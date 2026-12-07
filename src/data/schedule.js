// Master Schedule (Waterfall): mock data shaped like the PRD tables `gantt_items` and
// `schedule_revisions`. Front-end only: replace with API responses when the backend is built.
//
// item: { id, projectId, phase, name, functionId (Function List row) | null,
//         baselineStart, baselineEnd, actualStart | null, actualEnd | null,
//         progress (%, only for items without a function: a linked item takes its function's
//         rolled-up progress), isMilestone, dependsOn (item id) | null, dependencyType (FS | SS | FF) | null,
//         baselineVersion, durationDays (work days of effort; set when a re-baseline moves the dates,
//         otherwise the baseline's work days count) }
// revision: { id, projectId, version, reason, requestedBy, requestedAt, status (Pending | Approved | Rejected),
//             approvedBy (who decided), approvedAt, decisionNote, changes: [{ itemId, name, from, to }] }
//             (`changes` stands in for the PRD `snapshot`: the dates each item moves from and to)

export const SCHEDULE_PHASES = ['Requirement', 'Design', 'Development', 'SIT', 'UAT', 'Go-Live', 'Hypercare']

const item = (id, phase, name, baselineStart, baselineEnd, extra = {}) => ({
  id,
  projectId: 'crm',
  phase,
  name,
  functionId: null,
  baselineStart,
  baselineEnd,
  actualStart: null,
  actualEnd: null,
  progress: 0,
  isMilestone: false,
  dependsOn: null,
  dependencyType: null,
  baselineVersion: 1,
  ...extra,
})
const milestone = (id, phase, name, date, extra = {}) => item(id, phase, name, date, date, { isMilestone: true, ...extra })
const after = (dependsOn, dependencyType = 'FS') => ({ dependsOn, dependencyType })

export const SCHEDULE_ITEMS = [
  // CRM Revamp Phase 2
  milestone('g-crm-01', 'Requirement', 'Project kick-off', '2026-06-01', { actualStart: '2026-06-01', actualEnd: '2026-06-01', progress: 100 }),
  item('g-crm-02', 'Requirement', 'Requirement workshops', '2026-06-01', '2026-06-19', { actualStart: '2026-06-01', actualEnd: '2026-06-23', progress: 100, ...after('g-crm-01') }),
  milestone('g-crm-03', 'Requirement', 'BRD sign-off', '2026-06-19', { actualStart: '2026-06-24', actualEnd: '2026-06-24', progress: 100, ...after('g-crm-02') }),

  item('g-crm-04', 'Design', 'FSD & UISS', '2026-06-22', '2026-07-24', { actualStart: '2026-06-25', actualEnd: '2026-07-31', progress: 100, ...after('g-crm-03') }),
  item('g-crm-05', 'Design', 'TSD & data model', '2026-07-13', '2026-08-07', { actualStart: '2026-07-20', actualEnd: '2026-08-12', progress: 100, ...after('g-crm-04', 'SS') }),
  milestone('g-crm-06', 'Design', 'Design sign-off', '2026-08-07', { actualStart: '2026-08-12', actualEnd: '2026-08-12', progress: 100, ...after('g-crm-05') }),

  item('g-crm-07', 'Development', 'Lead capture', '2026-11-02', '2026-12-11', { functionId: 'f-crm-01', actualStart: '2026-11-02', ...after('g-crm-06') }),
  item('g-crm-08', 'Development', 'Lead scoring & qualification', '2026-10-12', '2026-12-04', { functionId: 'f-crm-02', actualStart: '2026-10-14', ...after('g-crm-06') }),
  item('g-crm-09', 'Development', 'Lead assignment rules', '2026-09-07', '2026-09-25', { functionId: 'f-crm-03', actualStart: '2026-09-07', actualEnd: '2026-09-29', ...after('g-crm-06') }),
  item('g-crm-10', 'Development', 'Pipeline board', '2026-09-07', '2026-10-02', { functionId: 'f-crm-04', actualStart: '2026-09-09', actualEnd: '2026-10-06', ...after('g-crm-06') }),
  item('g-crm-11', 'Development', 'Quotation builder', '2026-10-19', '2026-12-18', { functionId: 'f-crm-05', actualStart: '2026-10-21', ...after('g-crm-10') }),
  item('g-crm-12', 'Development', 'Case intake & routing', '2026-10-26', '2026-12-11', { functionId: 'f-crm-07', actualStart: '2026-10-28', ...after('g-crm-06') }),
  item('g-crm-13', 'Development', 'SLA timer & escalation', '2026-11-09', '2026-12-18', { functionId: 'f-crm-08', actualStart: '2026-11-16', ...after('g-crm-12', 'SS') }),
  item('g-crm-14', 'Development', 'Customer 360 view', '2026-11-23', '2026-12-31', { functionId: 'f-crm-09', ...after('g-crm-12', 'SS') }),
  milestone('g-crm-23', 'Development', 'Development complete', '2026-12-31', after('g-crm-14')),

  item('g-crm-15', 'SIT', 'SIT cycle 1', '2026-11-09', '2026-11-27', { actualStart: '2026-11-16', progress: 55, ...after('g-crm-10') }),
  item('g-crm-16', 'SIT', 'SIT cycle 2 (regression)', '2026-12-07', '2026-12-24', after('g-crm-15')),
  milestone('g-crm-17', 'SIT', 'SIT sign-off', '2026-12-24', after('g-crm-16')),

  item('g-crm-18', 'UAT', 'UAT with Sales & Service', '2027-01-04', '2027-01-20', after('g-crm-23')),
  milestone('g-crm-19', 'UAT', 'UAT sign-off', '2027-01-20', after('g-crm-18')),

  item('g-crm-20', 'Go-Live', 'Cut-over & data migration', '2027-01-21', '2027-01-29', after('g-crm-19')),
  milestone('g-crm-21', 'Go-Live', 'Go-live', '2027-01-29', after('g-crm-20')),

  item('g-crm-22', 'Hypercare', 'Hypercare support', '2027-02-01', '2027-02-26', after('g-crm-21')),
  milestone('g-crm-24', 'Hypercare', 'Hypercare exit & handover', '2027-02-26', after('g-crm-22', 'FF')),
]

export const SCHEDULE_REVISIONS = [
  {
    id: 'rev-crm-1',
    projectId: 'crm',
    version: 1,
    reason: 'Initial baseline after the kick-off and contract schedule review.',
    requestedBy: 'Rangga Aditama',
    requestedAt: '2026-06-02',
    status: 'Approved',
    approvedBy: 'Rangga Aditama',
    approvedAt: '2026-06-03',
    decisionNote: '',
    changes: [],
  },
]

// A project's own names for the phases (PRD Master Schedule; e.g. TMAP's "UR · User Requirement" for
// Requirement). The seven phases and their order stay; only the names change. Stored as
// [{ projectId, phase, label }] for renamed phases only, like the API's schedule_phase_names.
export const PHASE_LABEL_MAX = 40

/** The project's name for each phase: { [phase]: label }, standard names where none is set. */
export function phaseLabels(names, projectId) {
  const own = new Map((names ?? []).filter(n => n.projectId === projectId).map(n => [n.phase, n.label]))
  return Object.fromEntries(SCHEDULE_PHASES.map(phase => [phase, own.get(phase) ?? phase]))
}

/** Problems with a draft of phase names ({ [phase]: label }), by phase. Empty when it can be saved. */
export function phaseNameErrors(draft) {
  const errors = {}
  const seen = new Map()
  for (const phase of SCHEDULE_PHASES) {
    const label = (draft[phase] ?? '').trim()
    if (!label) errors[phase] = 'Give the phase a name.'
    else if (label.length > PHASE_LABEL_MAX) errors[phase] = `Keep it to ${PHASE_LABEL_MAX} characters.`
    else if (seen.has(label.toLowerCase())) errors[phase] = `“${label}” is already the name of ${seen.get(label.toLowerCase())}.`
    else seen.set(label.toLowerCase(), phase)
  }
  return errors
}
