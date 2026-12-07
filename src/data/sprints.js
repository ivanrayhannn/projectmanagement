// Sprints of the Agile side of a project (PRD Module 7, mock). Two-week sprints, Monday to Friday.
// state: 'closed' | 'active' | 'planned'. A closed sprint keeps what it committed and completed in
// story points, so velocity still reads after its items are archived. A task joins a sprint with
// `sprint` (the sprint id); `points` is its story point estimate and `rank` its place in the backlog
// (lower is higher priority).
export const SPRINT_STATES = {
  active: { label: 'Active', tone: 'info' },
  planned: { label: 'Planned', tone: 'neutral' },
  closed: { label: 'Closed', tone: 'positive' },
}

// Story point scale (Fibonacci) offered when estimating.
export const POINT_SCALE = [1, 2, 3, 5, 8, 13, 21]

export const SPRINTS = [
  { id: 'SPR-EDI-1', projectId: 'edi', name: 'Sprint 1', start: '2026-09-07', end: '2026-09-18', state: 'closed', goal: 'Gateway skeleton and vendor onboarding checklist', committed: 21, completed: 18 },
  { id: 'SPR-EDI-2', projectId: 'edi', name: 'Sprint 2', start: '2026-09-21', end: '2026-10-02', state: 'closed', goal: 'Receive and store 850 purchase orders', committed: 26, completed: 24 },
  { id: 'SPR-EDI-3', projectId: 'edi', name: 'Sprint 3', start: '2026-10-05', end: '2026-10-16', state: 'closed', goal: 'Acknowledge orders with 855', committed: 28, completed: 21 },
  { id: 'SPR-EDI-4', projectId: 'edi', name: 'Sprint 4', start: '2026-10-19', end: '2026-10-30', state: 'closed', goal: 'Partner profiles and AS2 certificates', committed: 24, completed: 23 },
  { id: 'SPR-EDI-5', projectId: 'edi', name: 'Sprint 5', start: '2026-11-02', end: '2026-11-13', state: 'closed', goal: 'Error queue with resend', committed: 27, completed: 20 },
  { id: 'SPR-EDI-6', projectId: 'edi', name: 'Sprint 6', start: '2026-11-16', end: '2026-11-27', state: 'active', goal: 'Send ASN 856 that passes the vendor gateway validator' },
  { id: 'SPR-EDI-7', projectId: 'edi', name: 'Sprint 7', start: '2026-11-30', end: '2026-12-11', state: 'planned', goal: 'Invoice 810 draft and partner dashboard' },
]
