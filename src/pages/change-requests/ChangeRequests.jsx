import { useState } from 'react'
import Icon from '../../components/ui/Icon.jsx'
import PageHeader from '../../components/ui/PageHeader.jsx'
import Segmented from '../../components/ui/Segmented.jsx'
import Tag from '../../components/ui/Tag.jsx'
import TargetLink from '../../components/ui/TargetLink.jsx'
import { CHANGE_REQUESTS, CR_STATUS } from '../../data/changeRequests.js'
import { formatLong, formatShort } from '../../lib/dates.js'
import './change-requests.css'

/** Route "/change-requests": change requests with impact (man-days), billability and approval trail. */
export default function ChangeRequests() {
  const [status, setStatus] = useState('all')
  const [selectedId, setSelectedId] = useState(CHANGE_REQUESTS[1].id)
  const rows = CHANGE_REQUESTS.filter(cr => status === 'all' || cr.status === status)
  const selected = CHANGE_REQUESTS.find(cr => cr.id === selectedId) ?? CHANGE_REQUESTS[0]
  const pendingImpact = CHANGE_REQUESTS.filter(cr => cr.status === 'review' || cr.status === 'draft').reduce((s, cr) => s + cr.impact, 0)

  const options = [
    { value: 'all', label: 'All', count: CHANGE_REQUESTS.length },
    ...Object.entries(CR_STATUS).map(([value, meta]) => ({ value, label: meta.label, count: CHANGE_REQUESTS.filter(cr => cr.status === value).length })),
  ]

  return (
    <main className="page">
      <div className="layout-stack">
        <PageHeader
          eyebrow="Intake · Change Request"
          eyebrowIcon="file-diff"
          title="Change Requests"
          summary={`${pendingImpact} man-days awaiting decision · approved CRs extend the project WBS or run as a CR project`}
          actions={
            <button type="button" className="btn btn--primary">
              <Icon name="plus" />
              New CR
            </button>
          }
        />

        <div className="split">
          <section className="card cr-list" aria-labelledby="cr-list-title">
            <div className="panel-head">
              <div className="panel-head__text">
                <h2 id="cr-list-title" className="card-title">Change requests</h2>
                <span className="hint">Select a CR to see its impact and approval trail</span>
              </div>
              <Segmented label="CR status" options={options} value={status} onChange={setStatus} />
            </div>
            <div className="table-scroll">
              <table className="data-table">
                <thead>
                  <tr>
                    <th scope="col" className="label-mono">Change request</th>
                    <th scope="col" className="label-mono">Project</th>
                    <th scope="col" className="label-mono num">Impact</th>
                    <th scope="col" className="label-mono">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.length === 0 ? <tr><td colSpan={4} className="empty">No change requests with this status.</td></tr> : null}
                  {rows.map(cr => (
                    <tr key={cr.id} className="data-row" aria-current={cr.id === selected.id ? 'true' : undefined} onClick={() => setSelectedId(cr.id)}>
                      <td>
                        <button type="button" className="cr-title" onClick={e => { e.stopPropagation(); setSelectedId(cr.id) }}>
                          {cr.title}
                        </button>
                        <span className="mono-faint">{cr.id} · {formatShort(cr.date)} · {cr.billable ? 'Billable' : 'Non-billable'}</span>
                      </td>
                      <td className="cr-project"><TargetLink target={{ type: 'project', id: cr.projectId }} /></td>
                      <td className="num mono">{cr.impact} md</td>
                      <td><Tag tone={CR_STATUS[cr.status].tone}>{CR_STATUS[cr.status].label}</Tag></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <article className="detail-card" aria-live="polite">
            <div className="wrap-row">
              <Tag tone={CR_STATUS[selected.status].tone}>{CR_STATUS[selected.status].label}</Tag>
              <span className="mono-faint">{selected.id}</span>
            </div>
            <h2 className="card-title">{selected.title}</h2>
            <dl className="detail-list">
              <dt>Project</dt>
              <dd><TargetLink target={{ type: 'project', id: selected.projectId }} /></dd>
              <dt>Requested by</dt>
              <dd>{selected.requestedBy}</dd>
              <dt>Submitted</dt>
              <dd>{formatLong(selected.date)}</dd>
              <dt>Impact</dt>
              <dd>{selected.impact} man-days · {selected.billable ? 'billable' : 'non-billable'}</dd>
            </dl>
            <p className="cr-reason">{selected.reason}</p>
            <div className="cr-trail">
              <h3 className="label-mono section-label">Approval trail</h3>
              <ol>
                {selected.history.map(step => (
                  <li key={step.date + step.step}>
                    <span className="mono-faint">{formatShort(step.date)}</span>
                    <span>{step.step}</span>
                  </li>
                ))}
              </ol>
            </div>
          </article>
        </div>
      </div>
    </main>
  )
}
