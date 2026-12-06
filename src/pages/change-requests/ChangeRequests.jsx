import { useState } from 'react'
import Icon from '../../components/ui/Icon.jsx'
import PageHeader from '../../components/ui/PageHeader.jsx'
import Segmented from '../../components/ui/Segmented.jsx'
import Tag from '../../components/ui/Tag.jsx'
import TargetLink from '../../components/ui/TargetLink.jsx'
import { FormModal, Field } from '../../components/ui/Modal.jsx'
import NewTaskModal from '../../components/records/NewTaskModal.jsx'
import { ProcessChangeModal, ProcessChangeSummary } from '../../components/flow/ProcessChange.jsx'
import { CrUploadModal, UploadButton, downloadCrTemplate, useCrUpload } from './CrUpload.jsx'
import { CR_STATUS } from '../../data/changeRequests.js'
import { useDb } from '../../store/db.js'
import { advanceChangeRequest, createChangeRequest } from '../../store/actions.js'
import { formatLong, formatShort } from '../../lib/dates.js'
import { setHashParams, useHashRoute } from '../../lib/useHashRoute.js'
import './change-requests.css'

// Next steps allowed from each status: Draft → In review → Approved / Rejected → Delivered.
const NEXT = {
  draft: [{ status: 'review', label: 'Submit for approval', icon: 'arrow-right', kind: 'primary' }],
  review: [
    { status: 'approved', label: 'Approve', icon: 'circle-check', kind: 'primary', ask: true },
    { status: 'rejected', label: 'Reject', icon: 'x', kind: 'danger', ask: true },
  ],
  approved: [{ status: 'delivered', label: 'Mark delivered', icon: 'badge-check', kind: 'primary' }],
  rejected: [{ status: 'draft', label: 'Reopen as draft', icon: 'history', kind: 'secondary' }],
  delivered: [],
}

/** Route "/change-requests": change requests with impact (man-days), billability, approval actions and trail. */
export default function ChangeRequests() {
  const db = useDb()
  const { params } = useHashRoute()
  const status = params.get('status') ?? 'all'
  const [creating, setCreating] = useState(false)
  const [decision, setDecision] = useState(null)
  const [taskFor, setTaskFor] = useState(null)
  const [viewing, setViewing] = useState(null)
  const upload = useCrUpload()
  const list = db.changeRequests
  const rows = list.filter(cr => status === 'all' || cr.status === status)
  const selected = list.find(cr => cr.id === params.get('id')) ?? list.find(cr => cr.status === 'review') ?? list[0]
  const pendingImpact = list.filter(cr => cr.status === 'review' || cr.status === 'draft').reduce((s, cr) => s + cr.impact, 0)

  const options = [
    { value: 'all', label: 'All', count: list.length },
    ...Object.entries(CR_STATUS).map(([value, meta]) => ({ value, label: meta.label, count: list.filter(cr => cr.status === value).length })),
  ]

  function act(step) {
    if (step.ask) setDecision({ cr: selected, step })
    else advanceChangeRequest(selected.id, step.status)
  }

  return (
    <main className="page">
      <div className="layout-stack">
        <PageHeader
          eyebrow="Intake · Change Request"
          eyebrowIcon="file-diff"
          title="Change Requests"
          summary={`${pendingImpact} man-days awaiting decision · approved CRs extend the project WBS or run as a CR project`}
          actions={
            <>
              <button type="button" className="btn btn--secondary" onClick={() => downloadCrTemplate()}>
                <Icon name="download" />
                Download template
              </button>
              <UploadButton onFile={file => upload.read(file)}>Upload Excel</UploadButton>
              <button type="button" className="btn btn--primary" onClick={() => setCreating(true)}>
                <Icon name="plus" />
                New CR
              </button>
            </>
          }
        />

        <div className="split">
          <section className="card cr-list" aria-labelledby="cr-list-title">
            <div className="panel-head">
              <div className="panel-head__text">
                <h2 id="cr-list-title" className="card-title">Change requests</h2>
                <span className="hint">Select a CR to see its impact and approval trail</span>
              </div>
              <Segmented label="CR status" options={options} value={status} onChange={value => setHashParams({ status: value === 'all' ? null : value })} />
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
                    <tr key={cr.id} className="data-row" aria-current={cr.id === selected?.id ? 'true' : undefined} onClick={() => setHashParams({ id: cr.id })}>
                      <td>
                        <button type="button" className="cr-title" onClick={e => { e.stopPropagation(); setHashParams({ id: cr.id }) }}>
                          {cr.title}
                        </button>
                        <span className="mono-faint">{cr.id} · {formatShort(cr.date)} · {cr.billable ? 'Billable' : 'Non-billable'}</span>
                      </td>
                      <td className="cr-project" onClick={e => e.stopPropagation()}><TargetLink target={{ type: 'project', id: cr.projectId }} /></td>
                      <td className="num mono">{cr.impact} md</td>
                      <td><Tag tone={CR_STATUS[cr.status].tone}>{CR_STATUS[cr.status].label}</Tag></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          {selected ? (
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
              {selected.details && Object.values(selected.details).some(Boolean) ? (
                <dl className="detail-list cr-details">
                  {selected.details.objective ? <><dt>Objective</dt><dd>{selected.details.objective}</dd></> : null}
                  {selected.details.scope ? <><dt>Scope</dt><dd>{selected.details.scope}</dd></> : null}
                  {selected.details.outOfScope ? <><dt>Out of scope</dt><dd>{selected.details.outOfScope}</dd></> : null}
                  {selected.details.systems ? <><dt>Systems</dt><dd>{selected.details.systems}</dd></> : null}
                  {selected.details.goLive ? <><dt>Go-live</dt><dd>{formatLong(selected.details.goLive)}</dd></> : null}
                  {selected.details.risks ? <><dt>Risks</dt><dd>{selected.details.risks}</dd></> : null}
                </dl>
              ) : null}

              <section className="cr-process" aria-labelledby="cr-process-title">
                <div className="cr-process__head">
                  <h3 id="cr-process-title" className="label-mono section-label">Process change · before / after</h3>
                  {selected.flows?.before || selected.flows?.after || selected.steps?.length ? (
                    <button type="button" className="btn btn--secondary btn--sm" onClick={() => setViewing({ cr: selected.id, view: 'after' })}>
                      <Icon name="maximize-2" />
                      Open flows
                    </button>
                  ) : null}
                </div>
                <ProcessChangeSummary cr={selected} onOpen={view => setViewing({ cr: selected.id, view })} />
                {!(selected.flows?.before || selected.flows?.after || selected.steps?.length) ? (
                  <p className="hint">No flow yet. Download the Excel for this CR, draw the Before and After flows, describe the steps, then upload it here.</p>
                ) : null}
                <div className="action-row">
                  <button type="button" className="btn btn--ghost btn--sm" onClick={() => downloadCrTemplate(selected)}>
                    <Icon name="download" />
                    Download Excel
                  </button>
                  <UploadButton className="btn btn--ghost btn--sm" onFile={file => upload.read(file, selected.id)}>Upload revision</UploadButton>
                </div>
                {selected.workbook ? <p className="mono-faint">Last upload: {selected.workbook.file} · {formatShort(selected.workbook.at)}</p> : null}
              </section>

              {NEXT[selected.status].length || selected.status === 'approved' ? (
                <div className="action-row">
                  {NEXT[selected.status].map(step => (
                    <button key={step.status} type="button" className={'btn btn--sm btn--' + step.kind} onClick={() => act(step)}>
                      <Icon name={step.icon} />
                      {step.label}
                    </button>
                  ))}
                  {selected.status === 'approved' ? (
                    <button type="button" className="btn btn--secondary btn--sm" onClick={() => setTaskFor(selected)}>
                      <Icon name="plus" />
                      Add WBS task
                    </button>
                  ) : null}
                </div>
              ) : null}

              <div className="cr-trail">
                <h3 className="label-mono section-label">Approval trail</h3>
                <ol>
                  {selected.history.map((step, i) => (
                    <li key={i}>
                      <span className="mono-faint">{formatShort(step.date)}</span>
                      <span>{step.step}</span>
                    </li>
                  ))}
                </ol>
              </div>
            </article>
          ) : null}
        </div>
      </div>

      <FormModal
        open={creating}
        onClose={() => setCreating(false)}
        eyebrow="Change Request"
        title="New change request"
        submitLabel="Save as draft"
        onSubmit={values => {
          const cr = createChangeRequest(values)
          setHashParams({ id: cr.id, status: null })
        }}
      >
        <Field label="Change" wide>
          <input className="input" name="title" required placeholder="What should change" />
        </Field>
        <Field label="Project" wide>
          <select className="input" name="projectId" required>
            {db.projects.map(p => <option key={p.id} value={p.id}>{p.code} · {p.name}</option>)}
          </select>
        </Field>
        <Field label="Requested by" wide>
          <input className="input" name="requestedBy" required placeholder="Client — department" />
        </Field>
        <Field label="Impact (man-days)">
          <input className="input" name="impact" type="number" min="0" step="0.5" required defaultValue="5" />
        </Field>
        <Field label="Billing">
          <select className="input" name="billable" defaultValue="yes">
            <option value="yes">Billable</option>
            <option value="no">Non-billable</option>
          </select>
        </Field>
        <Field label="Reason" wide>
          <textarea className="input" name="reason" required placeholder="Why the change is needed" />
        </Field>
      </FormModal>

      <FormModal
        open={Boolean(decision)}
        onClose={() => setDecision(null)}
        eyebrow={decision ? `${decision.cr.id} · ${decision.cr.title}` : ''}
        title={decision?.step.status === 'approved' ? 'Approve change request' : 'Reject change request'}
        submitLabel={decision?.step.label}
        onSubmit={values => advanceChangeRequest(decision.cr.id, decision.step.status, values.note)}
      >
        <Field label={decision?.step.status === 'approved' ? 'Approval note (optional)' : 'Reason for rejection'} wide>
          <textarea className="input" name="note" required={decision?.step.status === 'rejected'} />
        </Field>
        <p className="form__note">The decision is added to the approval trail with today's date.</p>
      </FormModal>

      <ProcessChangeModal
        key={viewing ? viewing.cr + viewing.view : 'viewer-closed'}
        open={Boolean(viewing)}
        onClose={() => setViewing(null)}
        cr={list.find(cr => cr.id === viewing?.cr)}
        initialView={viewing?.view}
      />

      <CrUploadModal
        key={upload.parsed?.uploadId ?? 'upload-closed'}
        parsed={upload.parsed}
        db={db}
        onClose={upload.clear}
        onSaved={cr => setHashParams({ id: cr.id, status: null })}
      />

      <NewTaskModal
        open={Boolean(taskFor)}
        onClose={() => setTaskFor(null)}
        initial={taskFor ? { title: `${taskFor.id}: ${taskFor.title}`, target: { type: 'project', id: taskFor.projectId }, estimate: taskFor.impact * 8 } : undefined}
      />
    </main>
  )
}
