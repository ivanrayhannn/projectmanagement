// Maintenance agreements (mock). basis: hours or visits; quota and used are in that unit.
export const MAINTENANCE_AGREEMENTS = [
  { id: 'MA-2026-07', name: 'Application Support — Fleet Portal', client: 'PT Sinar Logistik', party: 'Vendor', basis: 'hours', start: '2026-10-15', end: '2026-12-15', quota: 120, used: 59, pic: 'ilham', scope: 'L2/L3 support, minor enhancements up to 8 h each' },
  { id: 'MA-2026-02', name: 'Core Banking L2 Support', client: 'Bank Mandala', party: 'Internal', basis: 'hours', start: '2026-07-01', end: '2027-06-30', quota: 960, used: 612, pic: 'bayu', scope: 'Incident handling and batch monitoring, business hours' },
  { id: 'MA-2026-05', name: 'Branch Network On-site Support', client: 'Bank Mandala', party: 'Vendor', basis: 'visits', start: '2026-09-01', end: '2027-02-28', quota: 24, used: 21, pic: 'ardy', scope: 'On-site visits to West Java branches, max 4 h per visit' },
  { id: 'MA-2026-04', name: 'HRMS Payroll Hypercare', client: 'PT Nusantara Retail', party: 'Internal', basis: 'hours', start: '2026-09-01', end: '2026-11-30', quota: 200, used: 188, pic: 'bayu', scope: 'Post go-live payroll support for 3 payroll cycles' },
  { id: 'MA-2026-08', name: 'SIEM Managed Rules', client: 'Internal — Security', party: 'Internal', basis: 'hours', start: '2026-12-01', end: '2027-05-31', quota: 300, used: 0, pic: 'ilham', scope: 'Rule tuning and monthly threat review' },
]

export const BASIS_LABEL = { hours: 'Hours', visits: 'Visits' }
export const BASIS_UNIT = { hours: 'h', visits: 'visits' }
