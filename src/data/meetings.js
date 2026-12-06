// Meetings and their notes (mock). People are referenced by key: "sh:<stakeholder id>" or "tm:<team member id>".
export const MEETING_TYPES = ['Kick-off', 'Requirement workshop', 'CR discussion', 'Weekly progress', 'UAT review', 'Steering committee']

export const MEETING_STATUS = {
  scheduled: { label: 'Scheduled', tone: 'info' },
  'notes-due': { label: 'Notes due', tone: 'warning' },
  done: { label: 'Notes final', tone: 'positive' },
  draft: { label: 'Notes draft', tone: 'neutral' },
  cancelled: { label: 'Cancelled', tone: 'neutral' },
}

export const MEETINGS = [
  {
    id: 'MTG-006', title: 'UAT review — WhatsApp intake', type: 'UAT review', date: '2026-12-02', start: '10:00', end: '11:30',
    mode: 'Online', location: 'Teams', target: { type: 'project', id: 'crm' }, crId: 'CR-019', organizer: 'jundi',
    departmentIds: ['dep-arn-cc', 'dep-arn-it'], stakeholderIds: ['sh-hendra', 'sh-maya', 'sh-yusuf'], teamIds: ['jundi', 'ardy'],
    agenda: 'Walk through TO-BE flow test cases\nAuto-reply wording\nGo / no-go for pilot branches',
    status: 'scheduled', notes: null,
  },
  {
    id: 'MTG-005', title: 'Weekly progress — Core Banking parallel run', type: 'Weekly progress', date: '2026-11-27', start: '14:00', end: '15:00',
    mode: 'Onsite', location: 'Bank Mandala HQ, room 12B', target: { type: 'project', id: 'core' }, crId: null, organizer: 'rangga',
    departmentIds: ['dep-bm-fin', 'dep-bm-ops'], stakeholderIds: ['sh-ratna', 'sh-teguh', 'sh-agus'], teamIds: ['rangga', 'bayu'],
    agenda: 'Reconciliation results wave 0\nParallel run wave 1 readiness\nRisks and recovery plan',
    status: 'scheduled', notes: null,
  },
  {
    id: 'MTG-004', title: 'CR-019 impact discussion', type: 'CR discussion', date: '2026-11-24', start: '09:30', end: '10:30',
    mode: 'Online', location: 'Google Meet', target: { type: 'project', id: 'crm' }, crId: 'CR-019', organizer: 'jundi',
    departmentIds: ['dep-arn-sales', 'dep-arn-cc', 'dep-arn-it'], stakeholderIds: ['sh-dewi', 'sh-hendra', 'sh-maya', 'sh-yusuf'], teamIds: ['jundi', 'rangga', 'bayu'],
    agenda: 'AS-IS intake from branch WhatsApp\nTO-BE with WhatsApp Business API\nImpact 18 md and timeline',
    status: 'scheduled',
    notes: {
      status: 'final', updated: '2026-11-24', by: 'jundi',
      attendance: { 'sh:sh-dewi': 'present', 'sh:sh-hendra': 'present', 'sh:sh-maya': 'absent', 'sh:sh-yusuf': 'present', 'tm:jundi': 'present', 'tm:rangga': 'present', 'tm:bayu': 'present' },
      summary: 'Client agreed on the TO-BE flow with one official WhatsApp number and automatic case creation. Impact of 18 man-days accepted in principle; formal approval goes to the steering committee.',
      discussion: [
        { topic: 'AS-IS pain points', detail: 'Average 2 h delay before a case is in the CRM; account numbers mistyped when re-keyed from screenshots.' },
        { topic: 'New contacts', detail: 'Unknown numbers get an auto-reply asking name and account number; the answer creates a lead first.' },
        { topic: 'Routing', detail: 'Routing rule master (product + branch → agent group) maintained by the contact center lead.' },
      ],
      decisions: ['Use one official WhatsApp Business number for all branches.', 'Pilot in 3 branches before full rollout.'],
      actions: [
        { id: 'A1', text: 'Start Meta business verification for the official number', owner: 'sh:sh-yusuf', due: '2026-11-29', status: 'open', taskId: null },
        { id: 'A2', text: 'Draft auto-reply wording (ID + EN)', owner: 'sh:sh-hendra', due: '2026-11-28', status: 'done', taskId: null },
        { id: 'A3', text: 'Update CRM webhook design in the TSD', owner: 'tm:bayu', due: '2026-11-30', status: 'open', taskId: null },
      ],
      nextMeeting: '2026-12-02',
    },
  },
  {
    id: 'MTG-003', title: 'Payroll hypercare closing', type: 'Steering committee', date: '2026-11-21', start: '13:00', end: '14:00',
    mode: 'Online', location: 'Teams', target: { type: 'ma', id: 'MA-2026-04' }, crId: null, organizer: 'rangga',
    departmentIds: ['dep-nr-hr'], stakeholderIds: ['sh-sari'], teamIds: ['rangga', 'bayu'],
    agenda: 'Hypercare quota usage (94%)\nOpen payroll issues\nHand-over to regular support',
    status: 'scheduled', notes: null,
  },
  {
    id: 'MTG-002', title: 'SIEM log source workshop', type: 'Requirement workshop', date: '2026-11-18', start: '10:00', end: '12:00',
    mode: 'Onsite', location: 'DX office, Lt. 5', target: { type: 'project', id: 'siem' }, crId: 'CR-020', organizer: 'jundi',
    departmentIds: ['dep-int-sec', 'dep-int-ito'], stakeholderIds: ['sh-fajar', 'sh-wulan'], teamIds: ['jundi', 'ilham'],
    agenda: 'New cloud workloads going live in January\nLog sources and retention\nAlert ownership',
    status: 'scheduled',
    notes: {
      status: 'draft', updated: '2026-11-18', by: 'jundi',
      attendance: { 'sh:sh-fajar': 'present', 'sh:sh-wulan': 'present', 'tm:jundi': 'present', 'tm:ilham': 'present' },
      summary: 'Four new log sources are needed for the January cloud workloads. Draft CR to be raised by DX.',
      discussion: [{ topic: 'Log sources', detail: 'Cloud audit log, WAF, container runtime and identity provider.' }],
      decisions: ['Raise CR-020 for the 4 log sources (non-billable, internal).'],
      actions: [{ id: 'A1', text: 'Draft CR-020 with impact analysis', owner: 'tm:jundi', due: '2026-11-25', status: 'done', taskId: null }],
      nextMeeting: '',
    },
  },
]
