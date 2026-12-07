import { useState } from 'react'
import Modal from '../../components/ui/Modal.jsx'
import { DAILY_TASKS } from '../../data/dailyProgress.js'
import { formatShort } from '../../lib/dates.js'
import { ACTIVITY_MAX, REASON_MAX, changeErrors, lockedSince } from '../../lib/dailyProgress.js'
import { requestEntryChange } from '../../store/actions.js'
import { SendButton, SendError, useSend } from '../../components/ui/useSend.jsx'

const LABELS = { hours: 'hours', progress: 'progress', activity: 'what you did', reason: 'reason' }
const taskById = Object.fromEntries(DAILY_TASKS.map(t => [t.id, t]))

/**
 * Side panel to ask a PM to change an entry that is locked (after H+1). The entry keeps its values
 * until a PM approves; the request is logged.
 */
export default function ChangeRequest({ open, onClose, project, entry, entries }) {
  return (
    <Modal side open={open} onClose={onClose} eyebrow={`${project.code} · Daily Progress`} title={entry ? `Ask to change ${entry.id}` : 'Ask to change'}>
      {open && entry ? <ChangeFields entry={entry} entries={entries} onDone={onClose} /> : null}
    </Modal>
  )
}

function ChangeFields({ entry, entries, onDone }) {
  const [draft, setDraft] = useState({ hours: String(entry.hours), progress: String(entry.progress), activity: entry.activity, reason: '' })
  const [errors, setErrors] = useState({})
  const [tried, setTried] = useState(false)
  const send = useSend(`change:${entry.id}`)

  const change = (name, value) => {
    const next = { ...draft, [name]: value }
    setDraft(next)
    if (tried) setErrors(changeErrors(next, entry, entries))
  }
  const submit = event => {
    event.preventDefault()
    const found = changeErrors(draft, entry, entries)
    setTried(true)
    setErrors(found)
    if (Object.keys(found).length) {
      requestAnimationFrame(() => event.target.querySelector('[aria-invalid="true"]')?.focus())
      return
    }
    send.run(() => requestEntryChange(entry.id, draft) && onDone())
  }
  const props = name => ({ 'aria-invalid': errors[name] ? true : undefined, 'aria-describedby': `dp-change-${name}` })
  const note = (name, text) => <span id={`dp-change-${name}`} className={errors[name] ? 'field__error' : 'hint'}>{errors[name] ?? text}</span>

  return (
    <form className="form dp-form" onSubmit={submit} noValidate>
      <div className="form__note dp-locked-note">
        <strong>Locked since {formatShort(lockedSince(entry.date))}.</strong> The H+1 window of {formatShort(entry.date)} has ended, so a PM approves any change. Until then the entry keeps what was logged.
      </div>
      <dl className="dp-was field--wide">
        <div><dt>Task</dt><dd>{entry.taskId} · {taskById[entry.taskId]?.title ?? 'Task not found'}</dd></div>
        <div><dt>Logged</dt><dd>{entry.hours} h, {entry.progress}%</dd></div>
        <div><dt>Activity</dt><dd>{entry.activity}</dd></div>
      </dl>
      <label className={'field' + (errors.hours ? ' field--invalid' : '')}>
        <span className="field__label">Hours</span>
        <input className="input" type="number" inputMode="decimal" min="0.25" max="24" step="0.25" value={draft.hours} onChange={e => change('hours', e.target.value)} {...props('hours')} />
        {note('hours', `Was ${entry.hours} h`)}
      </label>
      <label className={'field' + (errors.progress ? ' field--invalid' : '')}>
        <span className="field__label">Progress (%)</span>
        <input className="input" type="number" inputMode="numeric" min="0" max="100" step="1" value={draft.progress} onChange={e => change('progress', e.target.value)} {...props('progress')} />
        {note('progress', `Was ${entry.progress}%`)}
      </label>
      <label className={'field field--wide' + (errors.activity ? ' field--invalid' : '')}>
        <span className="field__label">What you did</span>
        <textarea className="input" rows={3} maxLength={ACTIVITY_MAX + 50} value={draft.activity} onChange={e => change('activity', e.target.value)} {...props('activity')} />
        {note('activity', `${draft.activity.trim().length} of ${ACTIVITY_MAX} characters`)}
      </label>
      <label className={'field field--wide' + (errors.reason ? ' field--invalid' : '')}>
        <span className="field__label">Why it should change</span>
        <textarea className="input" rows={2} maxLength={REASON_MAX + 50} value={draft.reason} onChange={e => change('reason', e.target.value)} {...props('reason')} />
        {note('reason', 'The PM reads this before approving.')}
      </label>
      <SendError send={send} what="sent" />
      <div className="form__actions">
        <button type="button" className="btn btn--secondary" onClick={onDone}>Cancel</button>
        <SendButton send={send} label="Send to PM" busyLabel="Sending…" />
      </div>
      <span className="sr-only" role="status">{tried && Object.keys(errors).length ? `Fix the ${Object.keys(LABELS).filter(f => errors[f]).map(f => LABELS[f]).join(', ')}.` : ''}</span>
    </form>
  )
}
