// Minimal CSV reader for the Freshdesk import prototype (quoted fields, commas and newlines in quotes).
import { TODAY } from './dates.js'

export function parseCsv(text) {
  const rows = []
  let row = []
  let field = ''
  let quoted = false
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i]
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') {
        field += '"'
        i += 1
      } else if (ch === '"') quoted = false
      else field += ch
    } else if (ch === '"') quoted = true
    else if (ch === ',') {
      row.push(field)
      field = ''
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i += 1
      row.push(field)
      rows.push(row)
      row = []
      field = ''
    } else field += ch
  }
  if (field !== '' || row.length) {
    row.push(field)
    rows.push(row)
  }
  return rows.filter(r => r.some(cell => cell.trim() !== ''))
}

const COLUMN_ALIASES = {
  id: ['ticket id', 'id', 'ticket'],
  subject: ['subject', 'title'],
  company: ['company', 'company name', 'requester company'],
  type: ['type', 'ticket type'],
  priority: ['priority'],
  status: ['status'],
  created: ['created', 'created time', 'created at', 'date'],
}
const PRIORITIES = ['Urgent', 'High', 'Medium', 'Low']
const STATUSES = ['open', 'pending', 'resolved', 'closed']

/** Turn a Freshdesk CSV export into ticket records. Returns { tickets, columns, missing }. */
export function ticketsFromCsv(text) {
  const [header = [], ...body] = parseCsv(text.replace(/^﻿/, ''))
  const lower = header.map(h => h.trim().toLowerCase())
  const col = Object.fromEntries(Object.entries(COLUMN_ALIASES).map(([key, names]) => [key, lower.findIndex(h => names.includes(h))]))
  const missing = ['id', 'subject'].filter(key => col[key] === -1)
  const get = (row, key) => (col[key] === -1 ? '' : (row[col[key]] ?? '').trim())
  const tickets = missing.length ? [] : body.map(row => {
    const rawId = get(row, 'id')
    const priority = PRIORITIES.find(p => p.toLowerCase() === get(row, 'priority').toLowerCase()) ?? 'Medium'
    const status = STATUSES.find(s => s === get(row, 'status').toLowerCase()) ?? 'open'
    const created = /^\d{4}-\d{2}-\d{2}/.test(get(row, 'created')) ? get(row, 'created').slice(0, 10) : TODAY
    return {
      id: rawId ? (/^\d+$/.test(rawId) ? 'FD-' + rawId : rawId) : '',
      subject: get(row, 'subject'),
      company: get(row, 'company') || '—',
      type: get(row, 'type') || 'Incident',
      priority,
      status,
      created,
    }
  })
  return { tickets, columns: header.slice(0, 7), missing }
}

/** Sample export for trying the import: three new tickets and one that already exists. */
export const SAMPLE_CSV = [
  'Ticket ID,Subject,Company,Type,Priority,Status,Created',
  '48240,Branch teller printer offline after update,Bank Mandala,Incident,High,Open,2026-11-26',
  '48241,"Request: export fleet trips to Excel, by depot",PT Sinar Logistik,Service request,Medium,Open,2026-11-26',
  '48242,Interest in HR self-service mobile app,PT Kemitraan Energi,Inquiry,Low,Open,2026-11-26',
  '48231,Payroll slip not generated for contract staff,PT Nusantara Retail,Incident,Urgent,Open,2026-11-26',
].join('\n')
