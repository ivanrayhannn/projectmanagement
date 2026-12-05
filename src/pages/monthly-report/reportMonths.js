// Months (YYYY-MM) that have report entries, oldest first.
export function reportMonths(entries) {
  return [...new Set(entries.map(e => e.date.slice(0, 7)))].sort()
}
