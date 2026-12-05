// Client-side CSV download (UTF-8 with BOM so Excel opens it with the right encoding).
export function downloadCsv(filename, header, rows) {
  const escape = value => {
    const text = String(value ?? '')
    return /[",\n;]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text
  }
  const csv = [header, ...rows].map(row => row.map(escape).join(',')).join('\r\n')
  downloadText(filename, '﻿' + csv)
}

/** Download a text file built in the browser. */
export function downloadText(filename, text, type = 'text/csv;charset=utf-8') {
  const blob = new Blob([text], { type })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  link.click()
  URL.revokeObjectURL(url)
}
