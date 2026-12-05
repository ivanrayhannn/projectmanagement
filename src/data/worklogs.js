// Work history (timesheet) entries for this week (mock). Flow: logged (Catat) → reviewed (Review) → adjusted (Adjust).
export const WORKLOG_STATUS = {
  logged: { label: 'Logged', step: 'Catat', tone: 'info' },
  reviewed: { label: 'Reviewed', step: 'Review', tone: 'positive' },
  adjusted: { label: 'Adjusted', step: 'Adjust', tone: 'warning' },
}

export const WORKLOGS = [
  { id: 'WL-1093', date: '2026-11-26', member: 'bayu', taskId: 'TSK-212', hours: 2.5, activity: 'Reproduced slip job failure on staging', status: 'logged' },
  { id: 'WL-1092', date: '2026-11-26', member: 'ilham', taskId: 'TSK-209', hours: 3, activity: 'Depot filter UI and query params', status: 'logged' },
  { id: 'WL-1091', date: '2026-11-25', member: 'jundi', taskId: 'TSK-208', hours: 4, activity: 'Workshop with Finance on extract rules', status: 'reviewed' },
  { id: 'WL-1090', date: '2026-11-25', member: 'bayu', taskId: 'TSK-205', hours: 5, activity: 'Traced EOD batch, found rounding in cash module', status: 'reviewed' },
  { id: 'WL-1089', date: '2026-11-25', member: 'ardy', taskId: 'TSK-204', hours: 6, activity: 'Wrote 14 UAT scenarios for payroll cycle 2', status: 'reviewed' },
  { id: 'WL-1088', date: '2026-11-24', member: 'ilham', taskId: 'TSK-209', hours: 3, activity: 'Fleet dashboard filter — API contract', status: 'reviewed' },
  { id: 'WL-1087', date: '2026-11-24', member: 'bayu', taskId: 'TSK-210', hours: 6, activity: 'ASN segment mapping, 60% done', status: 'reviewed' },
  { id: 'WL-1086', date: '2026-11-24', member: 'jundi', taskId: 'TSK-199', hours: 2, activity: 'Batch review prep', status: 'adjusted', note: 'Moved 1 h to TSK-208 after review' },
  { id: 'WL-1085', date: '2026-11-24', member: 'ardy', taskId: 'TSK-207', hours: 2, activity: 'Printer driver package test', status: 'reviewed' },
  { id: 'WL-1084', date: '2026-11-23', member: 'rangga', taskId: 'TSK-206', hours: 1.5, activity: 'Vendor call on sandbox access', status: 'reviewed' },
  { id: 'WL-1083', date: '2026-11-23', member: 'ilham', taskId: 'TSK-200', hours: 5, activity: 'Service catalogue list screen', status: 'adjusted', note: 'Corrected from 6 h (duplicate entry)' },
  { id: 'WL-1082', date: '2026-11-23', member: 'ardy', taskId: 'TSK-211', hours: 3, activity: 'SIT scope review', status: 'reviewed' },
]
