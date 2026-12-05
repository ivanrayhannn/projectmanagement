import { useMemo, useState } from 'react'
import Icon from '../../components/ui/Icon.jsx'
import PageHeader from '../../components/ui/PageHeader.jsx'
import Segmented from '../../components/ui/Segmented.jsx'
import Tag from '../../components/ui/Tag.jsx'
import TargetLink from '../../components/ui/TargetLink.jsx'
import { IMPORT_BATCHES, TICKET_STATUS, TICKETS } from '../../data/tickets.js'
import { memberById } from '../../data/lookup.js'
import { formatShort } from '../../lib/dates.js'
import './tickets.css'

const PRIORITY_TONE = { Urgent: 'danger', High: 'warning', Medium: 'info', Low: 'neutral' }

// Reads a chosen CSV in the browser to preview it (header + row count). Nothing is uploaded or saved.
function useCsvPreview() {
  const [preview, setPreview] = useState(null)
  function onFile(event) {
    const file = event.target.files?.[0]
    if (!file) return
    file.text().then(text => {
      const lines = text.split(/\r?\n/).filter(line => line.trim() !== '')
      setPreview({ name: file.name, rows: Math.max(lines.length - 1, 0), columns: lines[0]?.split(',').slice(0, 6) ?? [] })
    })
  }
  return [preview, onFile]
}

/** Route "/tickets": Freshdesk tickets imported by CSV and routed to a project, MA or presales. */
export default function FreshdeskTickets() {
  const [status, setStatus] = useState('all')
  const [query, setQuery] = useState('')
  const [preview, onFile] = useCsvPreview()

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase()
    return TICKETS.filter(t => (status === 'all' || t.status === status) && (!q || `${t.id} ${t.subject} ${t.company}`.toLowerCase().includes(q)))
  }, [status, query])

  const options = [
    { value: 'all', label: 'All', count: TICKETS.length },
    ...Object.entries(TICKET_STATUS).map(([value, meta]) => ({ value, label: meta.label, count: TICKETS.filter(t => t.status === value).length })),
  ]

  return (
    <main className="page">
      <div className="layout-stack">
        <PageHeader
          eyebrow="Intake · Freshdesk"
          eyebrowIcon="ticket"
          title="Freshdesk Tickets"
          summary="Tickets imported from Freshdesk CSV exports, each routed to a project, a maintenance agreement or presales."
        />

        <div className="split">
          <section className="card tk-list" aria-labelledby="tk-list-title">
            <div className="panel-head">
              <div className="panel-head__text">
                <h2 id="tk-list-title" className="card-title">Tickets</h2>
                <span className="hint">Order-confirmed tickets become projects; support tickets charge an MA</span>
              </div>
              <label className="search-field">
                <Icon name="search" />
                <input type="search" placeholder="Search ticket or company" aria-label="Search tickets" value={query} onChange={e => setQuery(e.target.value)} />
              </label>
            </div>
            <div className="tk-filter">
              <Segmented label="Ticket status" options={options} value={status} onChange={setStatus} />
            </div>
            <div className="table-scroll">
              <table className="data-table">
                <thead>
                  <tr>
                    <th scope="col" className="label-mono">Ticket</th>
                    <th scope="col" className="label-mono">Priority</th>
                    <th scope="col" className="label-mono">Status</th>
                    <th scope="col" className="label-mono">Routed to · task</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.length === 0 ? <tr><td colSpan={4} className="empty">No tickets match this filter.</td></tr> : null}
                  {rows.map(t => (
                    <tr key={t.id}>
                      <td>
                        <span className="tk-ticket">
                          <strong>{t.subject}</strong>
                          <span className="mono-faint">{t.id} · {t.company} · {t.type} · {formatShort(t.created)}</span>
                        </span>
                      </td>
                      <td><Tag tone={PRIORITY_TONE[t.priority]}>{t.priority}</Tag></td>
                      <td>
                        <span className="wrap-row">
                          <Tag tone={TICKET_STATUS[t.status].tone}>{TICKET_STATUS[t.status].label}</Tag>
                          {t.orderConfirmed ? <Tag tone="positive" icon="badge-check">Order confirmed</Tag> : null}
                        </span>
                      </td>
                      <td className="tk-target">
                        <TargetLink target={t.link} />
                        {t.taskId ? (
                          <a className="link-chip" href="#/board">
                            <Icon name="link" />
                            <span className="mono-faint">{t.taskId}</span>
                            <span>on the board</span>
                          </a>
                        ) : null}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <aside className="tk-side">
            <section className="detail-card" aria-labelledby="tk-import-title">
              <h2 id="tk-import-title" className="card-title">Import CSV</h2>
              <label className="tk-drop">
                <Icon name="upload" />
                <span><strong>Choose a Freshdesk export</strong> or drop it here</span>
                <span className="hint">.csv · columns: Ticket ID, Subject, Company, Type, Priority, Status, Created</span>
                <input type="file" accept=".csv,text/csv" onChange={onFile} className="sr-only" />
              </label>
              {preview ? (
                <div className="tk-preview" aria-live="polite">
                  <p><Icon name="file-text" /> <strong>{preview.name}</strong> · {preview.rows} rows</p>
                  {preview.columns.length ? <p className="mono-faint">{preview.columns.join(' · ')}</p> : null}
                  <button type="button" className="btn btn--primary" disabled title="Available when the backend is connected">
                    <Icon name="upload" />
                    Import {preview.rows} tickets
                  </button>
                  <p className="hint">Preview only — import is enabled once the backend is connected.</p>
                </div>
              ) : null}
            </section>

            <section className="card tk-history" aria-labelledby="tk-history-title">
              <div className="panel-head">
                <h2 id="tk-history-title" className="card-title">Import history</h2>
              </div>
              <ul>
                {IMPORT_BATCHES.map(batch => (
                  <li key={batch.file}>
                    <span className="tk-history__file">{batch.file}</span>
                    <span className="mono-faint">
                      {formatShort(batch.at)} · {memberById[batch.by].name.split(' ')[0]} · {batch.imported}/{batch.rows} imported
                      {batch.duplicates ? ` · ${batch.duplicates} duplicates skipped` : ''}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          </aside>
        </div>
      </div>
    </main>
  )
}
