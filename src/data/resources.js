// Manpower & resource assignment (PRD Module 4), mock data until the backend exists.
//
// manpower:   { id, name, role, type: 'inhouse' | 'vendor', company, skills: [], hoursPerDay }
// allocation: { id, person, projectId, target: { type: 'function' | 'task', id }, percent, from, to, note? }
//
// `percent` is the share of a person's working day the assignment takes, on every work day from
// `from` to `to` (inclusive). A person's load on a day is the sum of their active allocations;
// above 100% they are overloaded. The in-house people are the DX team (data/team.js) by the same id.

export const COMPANY_TYPES = {
  inhouse: { label: 'In-house', tone: 'info' },
  vendor: { label: 'Vendor', tone: 'neutral' },
}

export const MANPOWER = [
  { id: 'rangga', name: 'Rangga Aditama', role: 'Project Manager', type: 'inhouse', company: 'DX Team', skills: ['Planning', 'Stakeholder management', 'Scrum'], hoursPerDay: 8 },
  { id: 'bayu', name: 'Bayu Prakoso', role: 'Backend Developer', type: 'inhouse', company: 'DX Team', skills: ['Java', 'Spring Boot', 'EDI X12', 'PostgreSQL'], hoursPerDay: 8 },
  { id: 'ilham', name: 'Ilham Ramadhan', role: 'Frontend Developer', type: 'inhouse', company: 'DX Team', skills: ['React', 'TypeScript', 'Accessibility'], hoursPerDay: 8 },
  { id: 'jundi', name: 'Jundi Aulia', role: 'Business Analyst', type: 'inhouse', company: 'DX Team', skills: ['BRD', 'FSD', 'Process mapping'], hoursPerDay: 8 },
  { id: 'ardy', name: 'Ardy Saputra', role: 'QA Engineer', type: 'inhouse', company: 'DX Team', skills: ['SIT', 'UAT', 'Playwright'], hoursPerDay: 8 },
  { id: 'yoga', name: 'Yoga Pratama', role: 'EDI Consultant', type: 'vendor', company: 'PT Integra Solusi', skills: ['EDI X12', 'AS2', 'Mapping'], hoursPerDay: 8 },
  { id: 'nadia', name: 'Nadia Putri', role: 'Business Analyst', type: 'vendor', company: 'PT Integra Solusi', skills: ['FSD', 'Data mapping', 'UAT'], hoursPerDay: 8 },
  { id: 'dimas', name: 'Dimas Wicaksono', role: 'Java Developer', type: 'vendor', company: 'PT Nusantara Digital', skills: ['Java', 'Batch', 'Oracle'], hoursPerDay: 8 },
  { id: 'sari', name: 'Sari Anggraini', role: 'QA Tester', type: 'vendor', company: 'PT Nusantara Digital', skills: ['SIT', 'Test data'], hoursPerDay: 6 },
]

const a = (id, person, projectId, type, targetId, percent, from, to, note) => ({ id, person, projectId, target: { type, id: targetId }, percent, from, to, ...(note ? { note } : {}) })

export const ALLOCATIONS = [
  a('AL-101', 'rangga', 'crm', 'function', 'f-crm-05', 30, '2026-11-02', '2026-12-18', 'Quotation approval rules with Sales'),
  a('AL-103', 'rangga', 'crm', 'function', 'f-crm-08', 20, '2026-11-16', '2027-01-29', 'SLA and escalation sign-off'),
  a('AL-102', 'rangga', 'edi', 'task', 'TSK-210', 20, '2026-11-02', '2026-12-31', 'Vendor coordination for the ASN mapping'),

  a('AL-111', 'bayu', 'crm', 'function', 'f-crm-01b', 40, '2026-11-09', '2026-12-11'),
  a('AL-112', 'bayu', 'crm', 'function', 'f-crm-05b', 30, '2026-11-16', '2026-12-18'),
  a('AL-113', 'bayu', 'edi', 'task', 'TSK-210', 30, '2026-11-23', '2026-12-04'),
  a('AL-114', 'bayu', 'edi', 'task', 'TSK-213', 20, '2026-11-23', '2026-11-27'),

  a('AL-121', 'ilham', 'crm', 'function', 'f-crm-05', 60, '2026-11-02', '2026-12-18'),
  a('AL-122', 'ilham', 'crm', 'function', 'f-crm-07', 30, '2026-11-16', '2026-12-04'),

  a('AL-131', 'jundi', 'crm', 'function', 'f-crm-02', 40, '2026-11-02', '2026-11-27'),
  a('AL-132', 'jundi', 'datawh', 'task', 'TSK-208', 50, '2026-11-16', '2026-12-11'),

  a('AL-141', 'ardy', 'crm', 'task', 'TSK-211', 60, '2026-11-23', '2026-12-18'),
  a('AL-142', 'ardy', 'hrms', 'function', 'f-hrm-03', 30, '2026-11-02', '2026-11-27'),

  a('AL-151', 'yoga', 'edi', 'task', 'TSK-210', 70, '2026-11-16', '2026-12-04'),
  a('AL-152', 'yoga', 'edi', 'task', 'TSK-214', 40, '2026-11-23', '2026-12-04'),

  a('AL-161', 'nadia', 'core', 'function', 'f-core-03', 50, '2026-11-02', '2026-12-18'),
  a('AL-162', 'nadia', 'core', 'function', 'f-core-02', 30, '2026-11-30', '2026-12-18'),

  a('AL-171', 'dimas', 'core', 'function', 'f-core-04', 100, '2026-11-02', '2027-01-15'),

  a('AL-181', 'sari', 'core', 'function', 'f-core-02', 50, '2026-11-16', '2026-12-11'),
]
