// Company work calendar (mock; PRD business rule 5): days off besides Saturdays and Sundays, for
// every project. kind: 'national' (public holiday) or 'company' (company leave day). The server
// keeps the same list in the holidays table; Settings will edit it.
export const DAYS_OFF = [
  { date: '2026-11-27', name: 'Company anniversary', kind: 'company' },
  { date: '2026-12-25', name: 'Christmas Day', kind: 'national' },
  { date: '2027-01-01', name: "New Year's Day", kind: 'national' },
]
