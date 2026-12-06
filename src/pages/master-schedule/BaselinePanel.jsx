import { useState } from 'react'
import Icon from '../../components/ui/Icon.jsx'
import Modal, { Field, FormModal } from '../../components/ui/Modal.jsx'
import Tag from '../../components/ui/Tag.jsx'
import { decideRebaseline, requestRebaseline } from '../../store/actions.js'
import { formatDate, workDaysDiff } from '../../lib/dates.js'

const STATUS_TONE = { Pending: 'warning', Approved: 'positive', Rejected: 'danger' }
const REASON_MIN = 15

function shift(from, to) {
  const days = workDaysDiff(from, to)
  if (!days) return null
  return <span className={'ms-var ms-var--' + (days > 0 ? 'late' : 'early')}>{days > 0 ? `+${days}d` : `−${-days}d`}</span>
}

// Old → new dates of one item. A milestone has one date.
function ChangeDates({ change }) {
  const milestone = change.from.start === change.from.end && change.to.start === change.to.end
  if (milestone) {
    return <span className="mono">{formatDate(change.from.end)} → {formatDate(change.to.end)} {shift(change.from.end, change.to.end)}</span>
  }
  return (
    <span className="ms-change__dates mono">
      <span>{formatDate(change.from.start)} – {formatDate(change.from.end)}</span>
      <span>→ {formatDate(change.to.start)} – {formatDate(change.to.end)} {shift(change.from.end, change.to.end)}</span>
    </span>
  )
}

function Revision({ revision, onDecide }) {
  const pending = revision.status === 'Pending'
  return (
    <li className={'ms-rev' + (pending ? ' ms-rev--pending' : '')}>
      <div className="ms-rev__head">
        <strong>Baseline v{revision.version}</strong>
        <Tag tone={STATUS_TONE[revision.status]}>{revision.status}</Tag>
      </div>
      <p className="ms-rev__reason">{revision.reason}</p>
      <dl className="ms-rev__facts">
        <div><dt className="label-mono">Requested</dt><dd>{revision.requestedBy}{revision.requestedAt ? `, ${formatDate(revision.requestedAt)}` : ''}</dd></div>
        {revision.approvedBy ? (
          <div>
            <dt className="label-mono">{revision.status === 'Rejected' ? 'Rejected' : 'Approved'}</dt>
            <dd>{revision.approvedBy}, {formatDate(revision.approvedAt)}{revision.decisionNote ? `: ${revision.decisionNote}` : ''}</dd>
          </div>
        ) : null}
      </dl>
      {revision.changes?.length ? (
        <details className="ms-rev__changes">
          <summary>{revision.changes.length} {revision.changes.length === 1 ? 'item moves' : 'items move'}</summary>
          <ul>
            {revision.changes.map(c => (
              <li key={c.itemId}>
                <span>{c.name}</span>
                <ChangeDates change={c} />
              </li>
            ))}
          </ul>
        </details>
      ) : <span className="hint">{revision.version === 1 ? 'First baseline of the schedule.' : 'No item moved.'}</span>}
      {pending ? (
        <div className="wrap-row">
          <button type="button" className="btn btn--primary btn--sm" onClick={() => onDecide(revision, 'Approved')}>
            <Icon name="check" />
            Approve
          </button>
          <button type="button" className="btn btn--secondary btn--sm" onClick={() => onDecide(revision, 'Rejected')}>
            <Icon name="x" />
            Reject
          </button>
        </div>
      ) : null}
    </li>
  )
}

/**
 * "Baseline change request" (PRD flow 4): a required reason and the items whose dates move, picked
 * from `candidates` ({ itemId, name, from, to, done }). Unfinished items start ticked; finished ones
 * keep their history unless ticked.
 */
export function RebaselineModal({ open, onClose, project, version, candidates, intro = 'Each item takes its actual or forecast dates. Finished items keep their old baseline unless you tick them.' }) {
  const [picked, setPicked] = useState(() => new Set(candidates.filter(c => !c.done).map(c => c.itemId)))
  const [errors, setErrors] = useState({})
  const allPicked = candidates.length > 0 && picked.size === candidates.length
  const toggle = id => {
    const next = new Set(picked)
    if (next.has(id)) next.delete(id)
    else next.add(id)
    setPicked(next)
    setErrors(e => ({ ...e, changes: null }))
  }

  return (
    <FormModal
      open={open}
      onClose={onClose}
      wide
      eyebrow={`${project.code} · Baseline v${version}`}
      title="Baseline change request"
      submitLabel="Send for approval"
      onSubmit={values => {
        const reason = values.reason.trim()
        const next = {
          reason: reason.length < REASON_MIN ? `Write at least ${REASON_MIN} characters, so the approver knows why the dates move.` : null,
          changes: picked.size ? null : 'Pick at least one item to move.',
        }
        setErrors(next)
        if (next.reason || next.changes) return false
        const changes = candidates.filter(c => picked.has(c.itemId)).map(({ itemId, name, from, to }) => ({ itemId, name, from, to }))
        return requestRebaseline(project.id, reason, changes) ? undefined : false
      }}
    >
      <Field label="Reason for the change" wide error={errors.reason} hint="Shown to the approver and kept with the revision.">
        <textarea
          className="input"
          name="reason"
          required
          rows={3}
          placeholder="E.g. vendor API sandbox arrived 3 weeks late; development and SIT move accordingly"
          onInput={() => errors.reason && setErrors(e => ({ ...e, reason: null }))}
        />
      </Field>

      <fieldset className="ms-pick field--wide">
        <legend className="field__label">New baseline dates</legend>
        <p className="hint">{intro}</p>
        {candidates.length ? (
          <div className="table-scroll ms-pick__scroll">
            <table className="data-table ms-pick__table">
              <thead>
                <tr>
                  <th scope="col">
                    <label className="ms-pick__hit">
                      <input
                        type="checkbox"
                        className="ms-pick__check"
                        checked={allPicked}
                        ref={el => { if (el) el.indeterminate = picked.size > 0 && !allPicked }}
                        onChange={() => setPicked(allPicked ? new Set() : new Set(candidates.map(c => c.itemId)))}
                        aria-label="Move every item"
                      />
                    </label>
                  </th>
                  <th scope="col" className="label-mono">Item</th>
                  <th scope="col" className="label-mono">Baseline → new</th>
                </tr>
              </thead>
              <tbody>
                {candidates.map(c => (
                  <tr key={c.itemId}>
                    <td>
                      <label className="ms-pick__hit">
                        <input type="checkbox" className="ms-pick__check" checked={picked.has(c.itemId)} onChange={() => toggle(c.itemId)} aria-label={`Move ${c.name}`} />
                      </label>
                    </td>
                    <td>
                      <span className="ms-pick__name">{c.name}</span>
                      {c.done ? <span className="hint"> · done</span> : null}
                    </td>
                    <td><ChangeDates change={c} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : <p className="hint">Every item runs on its baseline dates; nothing would move.</p>}
        {errors.changes ? <span className="field__error" role="alert">{errors.changes}</span> : null}
        <span className="hint" aria-live="polite">{picked.size} of {candidates.length} items move.</span>
      </fieldset>

      <p className="form__note">The request becomes baseline v{version + 1} once a PM approves it. Until then the schedule keeps baseline v{version}.</p>
    </FormModal>
  )
}

/** Side panel: the project's baseline revisions, newest first, with the PM's approve / reject on a pending one. */
export default function BaselinePanel({ open, onClose, project, revisions, candidates }) {
  const [requesting, setRequesting] = useState(false)
  const [decision, setDecision] = useState(null)
  const sorted = [...revisions].sort((a, b) => b.version - a.version)
  const current = sorted.find(r => r.status === 'Approved')
  const pending = sorted.find(r => r.status === 'Pending')

  return (
    <>
      <Modal open={open} onClose={onClose} side eyebrow={`${project.code} · Master Schedule`} title="Baseline revisions">
        <div className="ms-revs">
          <section className="ms-revs__current" aria-label="Current baseline">
            <span className="label-mono">Current baseline</span>
            <strong>{current ? `v${current.version}` : 'None yet'}</strong>
            {current ? <span className="hint">Approved by {current.approvedBy} on {formatDate(current.approvedAt)}</span> : null}
            <button
              type="button"
              className="btn btn--primary btn--sm"
              disabled={Boolean(pending)}
              aria-describedby={pending ? 'ms-revs-pending' : undefined}
              onClick={() => setRequesting(true)}
            >
              <Icon name="history" />
              Request re-baseline
            </button>
            {pending ? <span id="ms-revs-pending" className="hint">v{pending.version} is waiting for approval; decide on it first.</span> : null}
          </section>

          {sorted.length ? (
            <ol className="ms-revs__list" aria-label="Revisions, newest first">
              {sorted.map(r => <Revision key={r.id ?? r.version} revision={r} onDecide={(revision, status) => setDecision({ revision, status })} />)}
            </ol>
          ) : <p className="hint">No baseline yet. Request the first one once the schedule is planned.</p>}
        </div>
      </Modal>

      {requesting ? (
        <RebaselineModal
          open
          onClose={() => setRequesting(false)}
          project={project}
          version={current?.version ?? 0}
          candidates={candidates}
        />
      ) : null}

      <FormModal
        open={Boolean(decision)}
        onClose={() => setDecision(null)}
        eyebrow={decision ? `${project.code} · Baseline v${decision.revision.version}` : ''}
        title={decision?.status === 'Approved' ? 'Approve baseline change' : 'Reject baseline change'}
        submitLabel={decision?.status === 'Approved' ? 'Approve' : 'Reject'}
        onSubmit={values => decideRebaseline(decision.revision.id, decision.status, values.note.trim())}
      >
        {decision ? (
          <p className="ms-decision field--wide">
            {decision.status === 'Approved'
              ? `${decision.revision.changes.length} ${decision.revision.changes.length === 1 ? 'item takes' : 'items take'} the new dates and every item moves to baseline v${decision.revision.version}.`
              : `The schedule stays on its current baseline. ${decision.revision.requestedBy} sees your reason.`}
          </p>
        ) : null}
        <Field label={decision?.status === 'Approved' ? 'Approval note (optional)' : 'Reason for rejection'} wide>
          <textarea className="input" name="note" rows={3} required={decision?.status === 'Rejected'} />
        </Field>
      </FormModal>
    </>
  )
}
