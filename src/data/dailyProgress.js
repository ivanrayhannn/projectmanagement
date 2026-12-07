// Daily Progress (PRD Module 5), mock. Two ways of reporting, by phase:
//
// 1. Document phases (Requirement and Design, i.e. UR and DR in TMAP): a daily plan per function,
//    like the team's Excel "Daily Plan" sheet. Each function has planned and actual dates for four
//    steps: start, finish (the document is written), IS review and user review. The grid marks them
//    per day (SP / P / SPP for the plan, SR / R / SRR for the result, IP / IR and RP / RR for the
//    reviews) and the summaries count them per day, per report week and in total.
// 2. Other phases (Development to Hypercare): each person logs, per day and task, the hours spent,
//    the task's progress, what they did and any blocker. An entry can be changed until the next
//    work day (H+1); after that only through a change a PM approves.
//
// The weekly report covers the seven days up to the day before the weekly meeting (`meetingDay`,
// 0 Sunday … 6 Saturday), so its figures are final when the meeting starts.

/** Steps of a document function, in grid order. */
export const DOC_STEPS = [
  { id: 'start', label: 'Start', plan: 'SP', result: 'SR' },
  { id: 'finish', label: 'Finish', plan: 'P', result: 'R' },
  { id: 'isReview', label: 'IS review', plan: 'IP', result: 'IR' },
  { id: 'userReview', label: 'User review', plan: 'RP', result: 'RR' },
]

/** Status of a document function as of a day. */
export const DOC_STATUS = {
  finished: { label: 'Finished', tone: 'positive' },
  'on-schedule': { label: 'On schedule', tone: 'info' },
  advance: { label: 'Advance', tone: 'positive' },
  delay: { label: 'Delay', tone: 'danger' },
}

/** Day of the weekly meeting per project; projects not listed meet on Thursday. */
export const MEETING_DAY = { crm: 4, edi: 4 }

const steps = (start, finish, isReview, userReview) => ({ start, finish, isReview, userReview })
// change: a request to change a locked result, waiting for a PM ({ step, from, to, reason, requestedAt, requestedBy }).
const doc = (no, code, name, effort, vendorPic, userPic, plan, result) => ({ no, code, name, effort, vendorPic, userPic, plan, result, change: null })

export const DOC_PLANS = [
  {
    id: 'dp-edi-dr',
    projectId: 'edi',
    phase: 'Design',
    title: 'Design documents (FSD, UISS, TSD)',
    functions: [
      doc(1, 'EDI-OUT-01', 'ASN 856 outbound mapping', 3, 'Yoga Pratama', 'Dewi Larasati',
        steps('2026-11-02', '2026-11-06', '2026-11-11', '2026-11-18'),
        steps('2026-11-02', '2026-11-06', '2026-11-11', '2026-11-18')),
      doc(2, 'EDI-IN-01', 'PO 850 inbound mapping', 3, 'Yoga Pratama', 'Dewi Larasati',
        steps('2026-11-09', '2026-11-12', '2026-11-18', '2026-11-25'),
        steps('2026-11-09', '2026-11-13', '2026-11-18', '2026-11-25')),
      doc(3, 'EDI-OUT-02', 'Invoice 810 outbound mapping', 2, 'Nadia Putri', 'Jundi Aulia',
        steps('2026-11-09', '2026-11-11', '2026-11-18', '2026-11-25'),
        steps('2026-11-09', '2026-11-11', '2026-11-19', null)),
      doc(4, 'EDI-BAT-01', 'Vendor master sync batch', 2, 'Nadia Putri', 'Jundi Aulia',
        steps('2026-11-12', '2026-11-13', '2026-11-25', '2026-12-02'),
        steps('2026-11-12', '2026-11-13', '2026-11-24', null)),
      {
        ...doc(5, 'EDI-SCR-01', 'Carton label screen', 3, 'Yoga Pratama', 'Dewi Larasati',
          steps('2026-11-16', '2026-11-19', '2026-11-25', '2026-12-02'),
          steps('2026-11-16', '2026-11-19', '2026-11-25', null)),
        // A locked result the vendor asks to move: the UISS was signed off a day later than recorded.
        change: { step: 'finish', from: '2026-11-19', to: '2026-11-20', reason: 'The 19th was the draft; the UISS was signed off on the 20th', requestedAt: '2026-11-25', requestedBy: 'Yoga Pratama' },
      },
      doc(6, 'EDI-SCR-02', 'ASN error inquiry screen', 2, 'Yoga Pratama', 'Dewi Larasati',
        steps('2026-11-20', '2026-11-23', '2026-12-02', '2026-12-09'),
        steps('2026-11-23', null, null, null)),
      doc(7, 'EDI-IF-01', 'Shipment status interface', 3, 'Nadia Putri', 'Jundi Aulia',
        steps('2026-11-23', '2026-11-25', '2026-12-02', '2026-12-09'),
        steps('2026-11-23', '2026-11-25', null, null)),
      doc(8, 'EDI-BAT-02', 'Delivery schedule upload', 2, 'Nadia Putri', 'Jundi Aulia',
        steps('2026-11-26', '2026-11-27', '2026-12-02', '2026-12-09'),
        steps('2026-11-26', null, null, null)),
      doc(9, 'EDI-RPT-01', 'Vendor scorecard report', 2, 'Yoga Pratama', 'Dewi Larasati',
        steps('2026-11-26', '2026-11-30', '2026-12-09', '2026-12-11'),
        steps('2026-11-25', null, null, null)),
      doc(10, 'EDI-BAT-03', 'Retry and alert batch', 1, 'Nadia Putri', 'Jundi Aulia',
        steps('2026-12-01', '2026-12-01', '2026-12-09', '2026-12-11'),
        steps(null, null, null, null)),
      doc(11, 'EDI-SCR-03', 'Audit trail inquiry', 1, 'Yoga Pratama', 'Dewi Larasati',
        steps('2026-12-02', '2026-12-02', '2026-12-09', '2026-12-11'),
        steps(null, null, null, null)),
      doc(12, 'EDI-DB-01', 'ER diagram and DB structure', 3, 'Yoga Pratama', 'Dewi Larasati',
        steps('2026-11-02', '2026-12-01', '2026-12-09', '2026-12-11'),
        steps('2026-11-02', null, null, null)),
    ],
  },
  {
    id: 'dp-edi-ur',
    projectId: 'edi',
    phase: 'Requirement',
    title: 'User requirement documents',
    functions: [
      doc(1, 'EDI-UR-01', 'As-is EDI flow with vendors', 2, 'Yoga Pratama', 'Dewi Larasati',
        steps('2026-09-07', '2026-09-08', '2026-09-11', '2026-09-16'),
        steps('2026-09-07', '2026-09-08', '2026-09-11', '2026-09-16')),
      doc(2, 'EDI-UR-02', 'ASN and PO requirement', 3, 'Yoga Pratama', 'Dewi Larasati',
        steps('2026-09-09', '2026-09-11', '2026-09-16', '2026-09-23'),
        steps('2026-09-09', '2026-09-14', '2026-09-17', '2026-09-24')),
      doc(3, 'EDI-UR-03', 'Invoice requirement', 2, 'Nadia Putri', 'Jundi Aulia',
        steps('2026-09-14', '2026-09-15', '2026-09-23', '2026-09-30'),
        steps('2026-09-14', '2026-09-15', '2026-09-23', '2026-09-30')),
      doc(4, 'EDI-UR-04', 'Vendor master requirement', 2, 'Nadia Putri', 'Jundi Aulia',
        steps('2026-09-16', '2026-09-17', '2026-09-23', '2026-09-30'),
        steps('2026-09-16', '2026-09-17', '2026-09-22', '2026-09-30')),
      doc(5, 'EDI-UR-05', 'Non-functional requirement', 1, 'Yoga Pratama', 'Dewi Larasati',
        steps('2026-09-21', '2026-09-21', '2026-09-25', '2026-10-02'),
        steps('2026-09-21', '2026-09-21', '2026-09-25', '2026-10-02')),
    ],
  },
  {
    id: 'dp-crm-dr',
    projectId: 'crm',
    phase: 'Design',
    title: 'Design documents (FSD, UISS, TSD)',
    functions: [
      doc(1, 'CRM-LD-01', 'Lead capture', 3, 'Ilham Ramadhan', 'Rangga Aditama',
        steps('2026-06-22', '2026-06-26', '2026-07-01', '2026-07-08'),
        steps('2026-06-22', '2026-06-26', '2026-07-01', '2026-07-08')),
      doc(2, 'CRM-LD-02', 'Lead scoring and qualification', 3, 'Jundi Aulia', 'Rangga Aditama',
        steps('2026-06-29', '2026-07-03', '2026-07-08', '2026-07-15'),
        steps('2026-06-29', '2026-07-07', '2026-07-10', '2026-07-17')),
      doc(3, 'CRM-LD-03', 'Lead assignment rules', 2, 'Bayu Prakoso', 'Rangga Aditama',
        steps('2026-07-06', '2026-07-08', '2026-07-15', '2026-07-22'),
        steps('2026-07-06', '2026-07-08', '2026-07-15', '2026-07-22')),
      doc(4, 'CRM-OP-01', 'Opportunity pipeline', 3, 'Ilham Ramadhan', 'Rangga Aditama',
        steps('2026-07-13', '2026-07-17', '2026-07-22', '2026-07-29'),
        steps('2026-07-13', '2026-07-16', '2026-07-21', '2026-07-29')),
      doc(5, 'CRM-OP-02', 'Quotation builder and approval', 4, 'Bayu Prakoso', 'Rangga Aditama',
        steps('2026-07-20', '2026-07-24', '2026-07-29', '2026-08-05'),
        steps('2026-07-20', '2026-07-27', '2026-07-31', '2026-08-07')),
      doc(6, 'CRM-DB-01', 'TSD and data model', 3, 'Bayu Prakoso', 'Rangga Aditama',
        steps('2026-07-13', '2026-08-03', '2026-08-05', '2026-08-07'),
        steps('2026-07-13', '2026-08-03', '2026-08-05', '2026-08-07')),
    ],
  },
]

// People who log daily progress on a project (team member ids from data/team.js).
export const DAILY_TEAMS = { crm: ['rangga', 'bayu', 'ilham', 'jundi', 'ardy'] }

// Tasks the entries refer to. The API will join the tasks table; two of these are on the board.
export const DAILY_TASKS = [
  { id: 'TSK-211', title: 'SIT script: WhatsApp case intake (draft CR)', phase: 'SIT' },
  { id: 'TSK-206', title: 'Vendor API sandbox access for CRM SIT', phase: 'SIT' },
  { id: 'CRM-T-118', title: 'Quotation approval API', phase: 'Development' },
  { id: 'CRM-T-121', title: 'Opportunity pipeline board UI', phase: 'Development' },
  { id: 'CRM-T-124', title: 'Lead scoring rules with Sales', phase: 'Development' },
  { id: 'CRM-T-127', title: 'SIT defect triage, cycle 1', phase: 'SIT' },
]

const entry = (id, date, member, taskId, hours, progress, activity, extra = {}) => ({
  id, projectId: 'crm', date, member, taskId, hours, progress, activity, blocker: null, change: null, ...extra,
})

/**
 * Daily entries. progress: the task's % after the work. change: a request to change an entry after
 * H+1, waiting for a PM ({ hours, progress, activity, reason, requestedAt, requestedBy }).
 */
export const DAILY_ENTRIES = [
  entry('DP-501', '2026-11-19', 'bayu', 'CRM-T-118', 6, 40, 'Approval rules endpoint and unit tests'),
  entry('DP-502', '2026-11-19', 'ilham', 'CRM-T-121', 7, 35, 'Pipeline columns and drag between stages'),
  entry('DP-503', '2026-11-19', 'jundi', 'CRM-T-124', 4, 60, 'Scoring weights workshop with Sales'),
  entry('DP-504', '2026-11-19', 'ardy', 'TSK-211', 5, 30, 'SIT scenarios for case intake'),
  entry('DP-505', '2026-11-19', 'rangga', 'TSK-206', 1.5, 20, 'Followed up sandbox access with vendor'),
  entry('DP-506', '2026-11-20', 'bayu', 'CRM-T-118', 7, 55, 'Approval limits per role'),
  entry('DP-507', '2026-11-20', 'ilham', 'CRM-T-121', 6, 50, 'Stage totals and filters'),
  entry('DP-508', '2026-11-20', 'jundi', 'CRM-T-124', 5, 75, 'Updated scoring FSD after the workshop'),
  entry('DP-509', '2026-11-20', 'ardy', 'TSK-211', 6, 45, 'Test data for WhatsApp intake', { blocker: 'Vendor sandbox not open yet; using mocked endpoints' }),
  entry('DP-510', '2026-11-23', 'bayu', 'CRM-T-118', 6, 70, 'Approval history and notifications'),
  entry('DP-511', '2026-11-23', 'ilham', 'CRM-T-121', 7, 65, 'Empty and loading states of the board'),
  entry('DP-512', '2026-11-23', 'ardy', 'CRM-T-127', 4, 25, 'Logged 6 defects from SIT cycle 1'),
  entry('DP-513', '2026-11-23', 'rangga', 'TSK-206', 2, 40, 'Escalated sandbox access to procurement', { blocker: 'Waiting for the vendor contract addendum' }),
  entry('DP-514', '2026-11-24', 'bayu', 'CRM-T-118', 5, 80, 'Fixed rounding in approval limits', {
    change: { hours: 7, progress: 80, activity: 'Fixed rounding in approval limits, and code review', reason: 'Forgot 2 h of code review on the same task', requestedAt: '2026-11-26', requestedBy: 'bayu' },
  }),
  entry('DP-515', '2026-11-24', 'ilham', 'CRM-T-121', 6, 75, 'Keyboard moves between stages'),
  entry('DP-516', '2026-11-24', 'jundi', 'CRM-T-124', 6, 90, 'Scoring rules signed off by Sales'),
  entry('DP-517', '2026-11-24', 'ardy', 'CRM-T-127', 7, 55, 'Retest of 4 fixed defects'),
  entry('DP-518', '2026-11-25', 'bayu', 'CRM-T-118', 7, 90, 'Integration with quotation builder'),
  entry('DP-519', '2026-11-25', 'ilham', 'CRM-T-121', 5, 85, 'Review fixes from Rangga'),
  entry('DP-520', '2026-11-25', 'jundi', 'CRM-T-124', 3, 100, 'Handed scoring rules to Bayu'),
  entry('DP-521', '2026-11-25', 'ardy', 'TSK-211', 6, 60, 'Ran 9 of 15 intake scenarios', { blocker: '3 flows need the vendor sandbox' }),
  entry('DP-522', '2026-11-25', 'rangga', 'TSK-206', 1, 50, 'Procurement call on the addendum'),
  entry('DP-523', '2026-11-26', 'bayu', 'CRM-T-118', 4, 95, 'Final checks before code freeze'),
  entry('DP-524', '2026-11-26', 'ardy', 'CRM-T-127', 3, 70, 'Triage with Bayu on cycle 1 defects'),
]
