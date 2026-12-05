import { useMemo, useState } from 'react'
import Icon from '../../components/ui/Icon.jsx'
import PageHeader from '../../components/ui/PageHeader.jsx'
import Segmented from '../../components/ui/Segmented.jsx'
import Tag from '../../components/ui/Tag.jsx'
import TargetLink from '../../components/ui/TargetLink.jsx'
import { TICKET_PRIORITY_TONE } from '../../components/records/TicketDetail.jsx'
import { TICKET_STATUS } from '../../data/tickets.js'
import { memberById } from '../../data/lookup.js'
import { useDb } from '../../store/db.js'
import { importTickets } from '../../store/actions.js'
import { formatShort } from '../../lib/dates.js'
import { SAMPLE_CSV, ticketsFromCsv } from '../../lib/csv.js'
import { downloadText } from '../../lib/exportCsv.js'
import { setHashParams, useHashRoute } from '../../lib/useHashRoute.js'
import './tickets.css'

// Reads a chosen CSV in the browser and parses it into tickets, ready to import into the mock data.
function useCsvImport() {
  const [preview, setPreview] = useState(null)
  function read(name, text) {
    setPreview({ name, ...ticketsFromCsv(text) })
  }
  function onFile(event) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    file.text().then(text => read(file.name, text))
  }
  return { preview, setPreview, onFile, read }
}

/** Route "/tickets": Freshdesk tickets imported by CSV and routed to a project, MA or presales. Row click opens the ticket panel. */
export default function FreshdeskTickets() {
  const db = useDb()
  const { params } = useHashRoute()
  const status = params.get('status') ?? 'all'
  const [query, setQuery] = useState('')
  const [dragOver, setDragOver] = useState(false)
  const { preview, setPreview, onFile, read } = useCsvImport()
  const selected = params.get('ticket')

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase()
    return db.tickets.filter(t => (status === 'all' || (status === 'unrouted' ? !t.link : t.status === status)) && (!q || `${t.id} ${t.subject} ${t.company}`.toLowerCase().includes(q)))
  }, [db.tickets, status, query])

  const unrouted = db.tickets.filter(t => !t.link).length
  const options = [
    { value: 'all', label: 'All', count: db.tickets.length },
    ...Object.entries(TICKET_STATUS).map(([value, meta]) => ({ value, label: meta.label, count: db.tickets.filter(t => t.status === value).length })),
    ...(unrouted ? [{ value: 'unrouted', label: 'Not routed', count: unrouted }] : []),
  ]
  const existing = new Set(db.tickets.map(t => t.id))
  const newCount = preview ? preview.tickets.filter(t => t.id && !existing.has(t.id)).length : 0

  function runImport() {
    importTickets(preview.tickets, preview.name)
    setPreview(null)
    setHashParams({ status: null })
  }

  return (
    <main className="page">
      <div className="layout-stack">
        <PageHeader
          eyebrow="Intake · Freshdesk"
          eyebrowIcon="ticket"
          title="Freshdesk Tickets"
          summary="Tickets imported from Freshdesk CSV exports, each routed to a project, a maintenance agreement or presales. Click a ticket to route it or create a task."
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
              <Segmented label="Ticket status" options={options} value={status} onChange={value => setHashParams({ status: value === 'all' ? null : value })} />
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
                    <tr key={t.id} className="data-row" aria-current={t.id === selected ? 'true' : undefined} onClick={() => setHashParams({ ticket: t.id })}>
                      <td>
                        <span className="tk-ticket">
                          <button type="button" className="tk-ticket__open" onClick={e => { e.stopPropagation(); setHashParams({ ticket: t.id }) }}>{t.subject}</button>
                          <span className="mono-faint">{t.id} · {t.company} · {t.type} · {formatShort(t.created)}</span>
                        </span>
                      </td>
                      <td><Tag tone={TICKET_PRIORITY_TONE[t.priority]}>{t.priority}</Tag></td>
                      <td>
                        <span className="wrap-row">
                          <Tag tone={TICKET_STATUS[t.status].tone}>{TICKET_STATUS[t.status].label}</Tag>
                          {t.orderConfirmed ? <Tag tone="positive" icon="badge-check">Order confirmed</Tag> : null}
                        </span>
                      </td>
                      <td className="tk-target" onClick={e => e.stopPropagation()}>
                        {t.link ? <TargetLink target={t.link} /> : (
                          <button type="button" className="btn btn--secondary btn--sm" onClick={() => setHashParams({ ticket: t.id })}>
                            <Icon name="arrow-right" />
                            Route
                          </button>
                        )}
                        {t.taskId ? (
                          <button type="button" className="link-chip" onClick={() => setHashParams({ task: t.taskId })}>
                            <Icon name="link" />
                            <span className="mono-faint">{t.taskId}</span>
                            <span>on the board</span>
                          </button>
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
              <label
                className={'tk-drop' + (dragOver ? ' is-drop-target' : '')}
                onDragOver={e => { e.preventDefault(); setDragOver(true) }}
                onDragLeave={() => setDragOver(false)}
                onDrop={e => {
                  e.preventDefault()
                  setDragOver(false)
                  const file = e.dataTransfer.files?.[0]
                  if (file) file.text().then(text => read(file.name, text))
                }}
              >
                <Icon name="upload" />
                <span><strong>Choose a Freshdesk export</strong> or drop it here</span>
                <span className="hint">.csv · columns: Ticket ID, Subject, Company, Type, Priority, Status, Created</span>
                <input type="file" accept=".csv,text/csv" onChange={onFile} className="sr-only" />
              </label>
              <div className="action-row">
                <button type="button" className="btn btn--secondary btn--sm" onClick={() => read('freshdesk-export-sample.csv', SAMPLE_CSV)}>
                  <Icon name="file-text" />
                  Try sample file
                </button>
                <button type="button" className="btn btn--ghost btn--sm" onClick={() => downloadText('freshdesk-export-sample.csv', SAMPLE_CSV)}>
                  <Icon name="download" />
                  Download sample
                </button>
              </div>
              {preview ? (
                <div className="tk-preview" aria-live="polite">
                  <p><Icon name="file-text" /> <strong>{preview.name}</strong> · {preview.tickets.length} rows</p>
                  {preview.missing.length ? (
                    <p className="hint">Missing required column: {preview.missing.join(', ')}. Use the Freshdesk ticket export format.</p>
                  ) : (
                    <>
                      <p className="mono-faint">{preview.columns.join(' · ')}</p>
                      <ul className="record-list">
                        {preview.tickets.slice(0, 5).map((t, i) => (
                          <li key={t.id + i}>
                            <span><span className="mono-faint">{t.id || 'no id'}</span> {t.subject}</span>
                            {existing.has(t.id) ? <Tag tone="neutral">Duplicate</Tag> : <Tag tone="info">New</Tag>}
                          </li>
                        ))}
                      </ul>
                      <div className="action-row">
                        <button type="button" className="btn btn--primary" onClick={runImport} disabled={newCount === 0}>
                          <Icon name="upload" />
                          Import {newCount} tickets
                        </button>
                        <button type="button" className="btn btn--ghost" onClick={() => setPreview(null)}>Cancel</button>
                      </div>
                      <p className="hint">Duplicates (same ticket ID) are skipped. New tickets arrive as “Not routed”.</p>
                    </>
                  )}
                </div>
              ) : null}
            </section>

            <section className="card tk-history" aria-labelledby="tk-history-title">
              <div className="panel-head">
                <h2 id="tk-history-title" className="card-title">Import history</h2>
              </div>
              <ul>
                {db.importBatches.map((batch, i) => (
                  <li key={batch.file + i}>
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
