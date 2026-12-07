import { useState } from 'react'
import Icon from '../../components/ui/Icon.jsx'
import Modal from '../../components/ui/Modal.jsx'
import Tag from '../../components/ui/Tag.jsx'
import { DAILY_TASKS, DOC_STEPS } from '../../data/dailyProgress.js'
import { memberById } from '../../data/lookup.js'
import { CURRENT_MEMBER_ID } from '../../data/team.js'
import { formatShort } from '../../lib/dates.js'
import { REASON_MAX } from '../../lib/dailyProgress.js'
import { decideEntryChange, decideResultChange } from '../../store/actions.js'
import { SendButton, SendError, useSend } from '../../components/ui/useSend.jsx'

const taskById = Object.fromEntries(DAILY_TASKS.map(t => [t.id, t]))
const personName = id => memberById[id]?.name ?? id
const hoursText = h => `${Number.isInteger(h) ? h : h.toFixed(1)} h`

/** Change requests of a project waiting for a PM: daily entries and UR/DR results, oldest first. */
export function pendingChanges(entries, plans) {
  const fromEntries = entries.filter(e => e.change).map(e => ({ key: e.id, kind: 'entry', entry: e, at: e.change.requestedAt, by: e.change.requestedBy }))
  const fromPlans = plans.flatMap(p => p.functions.filter(f => f.change).map(f => ({ key: `${p.id}-${f.no}`, kind: 'result', plan: p, fn: f, at: f.change.requestedAt, by: f.change.requestedBy })))
  return [...fromEntries, ...fromPlans].sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : a.key.localeCompare(b.key)))
}

/** Decisions taken on the project's progress, newest first. */
function decisions(entries, plans) {
  const fromEntries = entries.flatMap(e => (e.history ?? []).map((h, i) => ({ key: `${e.id}-${i}`, what: `${e.id} · ${e.taskId}`, ...h })))
  const fromPlans = plans.flatMap(p => p.functions.flatMap(f => (f.history ?? []).map((h, i) => ({ key: `${p.id}-${f.no}-${i}`, what: `${f.code} · ${DOC_STEPS.find(s => s.id === h.change.step)?.label}`, ...h }))))
  return [...fromEntries, ...fromPlans].sort((a, b) => (a.at < b.at ? 1 : -1))
}

/**
 * Side panel where a PM approves or rejects changes to locked progress (PRD rule 4). Approving
 * writes the new values; rejecting keeps the old ones. Both need the PM to read the reason; a
 * rejection says why. A PM does not decide on their own request.
 */
export default function ApprovalPanel({ open, onClose, project, entries, plans, labels, isAdmin }) {
  const waiting = pendingChanges(entries, plans)
  const done = decisions(entries, plans).slice(0, 5)
  return (
    <Modal side open={open} onClose={onClose} eyebrow={`${project.code} · Daily Progress`} title="Changes to approve">
      {open ? (
        <div className="dp-approvals">
          <p className="form__note">
            Entries and results lock after H+1. These changes wait for your decision; until then the old values count in the weekly report. Decisions are kept in the activity log.
          </p>
          {waiting.length === 0 ? (
            <p className="dp-approvals__empty">
              <Icon name="circle-check" />
              Nothing waits for approval.
            </p>
          ) : (
            <ol className="dp-approvals__list" aria-label={`${waiting.length} ${waiting.length === 1 ? 'change' : 'changes'} waiting`}>
              {waiting.map(item => (
                <li key={item.key}>
                  <ChangeCard item={item} labels={labels} own={item.by === CURRENT_MEMBER_ID && !isAdmin} />
                </li>
              ))}
            </ol>
          )}
          {done.length ? (
            <section aria-labelledby="dp-decided-title" className="dp-decided">
              <h3 id="dp-decided-title" className="label-sm">Recent decisions</h3>
              <ul>
                {done.map(d => (
                  <li key={d.key}>
                    <Tag tone={d.decision === 'approved' ? 'positive' : 'danger'}>{d.decision === 'approved' ? 'Approved' : 'Rejected'}</Tag>
                    <span>{d.what}</span>
                    <span className="meta-text">{formatShort(d.at)} by {personName(d.by)}{d.note ? `: ${d.note}` : ''}</span>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
        </div>
      ) : null}
    </Modal>
  )
}

function ChangeCard({ item, labels, own }) {
  const [note, setNote] = useState('')
  const [error, setError] = useState(null)
  const id = `dp-decide-${item.key}`
  const send = useSend(`decide:${item.key}`)
  // The decision being sent, so only its button shows the wait.
  const [deciding, setDeciding] = useState(null)
  const busy = decision => ({ ...send, sending: send.sending && deciding === decision })

  const decide = decision => {
    if (decision === 'rejected' && !note.trim()) {
      setError('Say why you reject it; the requester sees this.')
      document.getElementById(id)?.focus()
      return
    }
    if (note.trim().length > REASON_MAX) {
      setError(`Keep it to ${REASON_MAX} characters.`)
      return
    }
    if (send.sending) return
    setDeciding(decision)
    send.run(() => (item.kind === 'entry' ? decideEntryChange(item.entry.id, decision, note) : decideResultChange(item.plan.id, item.fn.no, decision, note)))
  }

  return (
    <article className="dp-card" aria-labelledby={`${id}-title`}>
      <header className="dp-card__head">
        <h3 id={`${id}-title`} className="dp-card__title">
          {item.kind === 'entry' ? `${item.entry.id} · ${item.entry.taskId}` : `${item.fn.code} · ${item.fn.name}`}
        </h3>
        <span className="meta-text">
          {personName(item.by)} asked on {formatShort(item.at)}
          {item.kind === 'entry' ? `, for ${formatShort(item.entry.date)}` : `, ${labels[item.plan.phase]}`}
        </span>
      </header>
      {item.kind === 'entry' ? <EntryDiff entry={item.entry} /> : <ResultDiff fn={item.fn} />}
      <p className="dp-card__reason"><span className="meta-text">Reason</span>{item.kind === 'entry' ? item.entry.change.reason : item.fn.change.reason}</p>
      {own ? (
        <p className="hint">You asked for this change, so another PM or an admin decides on it.</p>
      ) : (
        <>
          <label className={'field' + (error ? ' field--invalid' : '')}>
            <span className="field__label">Note (needed to reject)</span>
            <textarea id={id} className="input" rows={2} value={note} onChange={e => { setNote(e.target.value); setError(null) }} aria-invalid={error ? true : undefined} aria-describedby={`${id}-note`} />
            <span id={`${id}-note`} className={error ? 'field__error' : 'hint'}>{error ?? 'Optional when you approve.'}</span>
          </label>
          <SendError send={send} what="decided" />
          <div className="dp-card__actions">
            <SendButton type="button" send={busy('rejected')} className="btn btn--secondary btn--sm" icon="x" label="Reject" busyLabel="Rejecting…" onClick={() => decide('rejected')} />
            <SendButton type="button" send={busy('approved')} className="btn btn--primary btn--sm" icon="check" label="Approve" busyLabel="Approving…" onClick={() => decide('approved')} />
          </div>
        </>
      )}
    </article>
  )
}

function Diff({ label, from, to }) {
  const same = from === to
  return (
    <div className={'dp-diff__row' + (same ? ' is-same' : '')}>
      <dt>{label}</dt>
      <dd>
        {same ? <span>{from}</span> : (
          <>
            <del><span className="sr-only">was </span>{from}</del>
            <Icon name="arrow-right" />
            <ins><span className="sr-only">becomes </span>{to}</ins>
          </>
        )}
      </dd>
    </div>
  )
}

function EntryDiff({ entry }) {
  const c = entry.change
  return (
    <dl className="dp-diff">
      <div className="dp-diff__row is-same"><dt>Task</dt><dd>{taskById[entry.taskId]?.title ?? entry.taskId}</dd></div>
      <Diff label="Hours" from={hoursText(entry.hours)} to={hoursText(c.hours)} />
      <Diff label="Progress" from={`${entry.progress}%`} to={`${c.progress}%`} />
      <Diff label="Activity" from={entry.activity} to={c.activity ?? entry.activity} />
    </dl>
  )
}

function ResultDiff({ fn }) {
  const c = fn.change
  const step = DOC_STEPS.find(s => s.id === c.step)
  return (
    <dl className="dp-diff">
      <Diff label={step?.label ?? c.step} from={`done ${formatShort(c.from)}`} to={c.to ? `done ${formatShort(c.to)}` : 'not done'} />
      <div className="dp-diff__row is-same"><dt>Planned</dt><dd>{fn.plan[c.step] ? formatShort(fn.plan[c.step]) : 'not planned'}</dd></div>
    </dl>
  )
}
