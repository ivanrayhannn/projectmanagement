import { useState } from 'react'
import Modal from '../../components/ui/Modal.jsx'
import { DOC_STEPS } from '../../data/dailyProgress.js'
import { formatShort } from '../../lib/dates.js'
import { REASON_MAX, editableUntil, resultChangeErrors, stepName } from '../../lib/dailyProgress.js'
import { requestResultChange } from '../../store/actions.js'
import { SendButton, SendError, useSend } from '../../components/ui/useSend.jsx'

/**
 * Modal to ask a PM to change a locked result of a UR/DR function: move the day a step was done, or
 * mark it not done. The grid keeps the recorded day until a PM approves.
 */
export default function ResultChange({ open, onClose, plan, fn, step, today }) {
  return (
    <Modal open={open} onClose={onClose} eyebrow={fn ? `${fn.code} · ${fn.name}` : undefined} title="Ask to change a result">
      {open && fn ? <ChangeFields plan={plan} fn={fn} initialStep={step} today={today} onDone={onClose} /> : null}
    </Modal>
  )
}

function ChangeFields({ plan, fn, initialStep, today, onDone }) {
  const locked = DOC_STEPS.filter(s => fn.result[s.id] && today > editableUntil(fn.result[s.id]))
  const [draft, setDraft] = useState({ step: initialStep ?? locked[0]?.id ?? '', to: '', notDone: false, reason: '' })
  const [errors, setErrors] = useState({})
  const [tried, setTried] = useState(false)
  const send = useSend(`result-change:${plan.id}:${fn.no}`)
  const value = d => ({ step: d.step, to: d.notDone ? '' : d.to, reason: d.reason })
  const step = DOC_STEPS.find(s => s.id === draft.step)
  const from = step ? fn.result[step.id] : null

  // An empty day only means "not done" when that box is ticked.
  const check = d => {
    const found = resultChangeErrors(fn, value(d), today)
    if (!d.notDone && !d.to && !found.step) found.to = 'Pick the day it was done, or mark it as not done.'
    return found
  }
  const change = patch => {
    const next = { ...draft, ...patch }
    setDraft(next)
    if (tried) setErrors(check(next))
  }
  const submit = event => {
    event.preventDefault()
    const found = check(draft)
    setTried(true)
    setErrors(found)
    if (Object.keys(found).length) {
      requestAnimationFrame(() => event.target.querySelector('[aria-invalid="true"]')?.focus())
      return
    }
    send.run(() => requestResultChange(plan.id, fn.no, value(draft)) && onDone())
  }
  const props = name => ({ 'aria-invalid': errors[name] ? true : undefined, 'aria-describedby': `dp-rc-${name}` })

  if (!locked.length) {
    return (
      <div className="dp-form">
        <p className="form__note">No result of this function is locked yet, so it can be changed directly in Record progress.</p>
        <div className="form__actions">
          <button type="button" className="btn btn--primary" onClick={onDone}>Close</button>
        </div>
      </div>
    )
  }

  return (
    <form className="form dp-form" onSubmit={submit} noValidate>
      <p className="form__note">
        Results lock after the next work day (H+1). The PM approves a change before the grid and the weekly figures move; the request and the decision are kept in the activity log.
      </p>
      <label className={'field field--wide' + (errors.step ? ' field--invalid' : '')}>
        <span className="field__label">Step</span>
        <select className="input" value={draft.step} onChange={e => change({ step: e.target.value, to: '', notDone: false })} {...props('step')}>
          {locked.map(s => <option key={s.id} value={s.id}>{s.label}, done {formatShort(fn.result[s.id])}</option>)}
        </select>
        <span id="dp-rc-step" className={errors.step ? 'field__error' : 'hint'}>
          {errors.step ?? (fn.plan[draft.step] ? `Planned ${formatShort(fn.plan[draft.step])}` : 'Not planned')}
        </span>
      </label>
      <label className={'field' + (errors.to ? ' field--invalid' : '')}>
        <span className="field__label">Done on</span>
        <input className="input" type="date" max={today} value={draft.to} disabled={draft.notDone} onChange={e => change({ to: e.target.value })} {...props('to')} />
        <span id="dp-rc-to" className={errors.to ? 'field__error' : 'hint'}>
          {errors.to ?? (draft.notDone ? `From ${formatShort(from)} to not done` : draft.to ? `From ${formatShort(from)} to ${formatShort(draft.to)}` : `Now ${formatShort(from)}`)}
        </span>
      </label>
      <label className="dp-check">
        <input type="checkbox" checked={draft.notDone} onChange={e => change({ notDone: e.target.checked, to: '' })} />
        <span>The {step ? stepName(step) : 'step'} was not done</span>
      </label>
      <label className={'field field--wide' + (errors.reason ? ' field--invalid' : '')}>
        <span className="field__label">Why it should change</span>
        <textarea className="input" rows={3} maxLength={REASON_MAX + 50} value={draft.reason} onChange={e => change({ reason: e.target.value })} {...props('reason')} />
        <span id="dp-rc-reason" className={errors.reason ? 'field__error' : 'hint'}>{errors.reason ?? 'The PM reads this before approving.'}</span>
      </label>
      <SendError send={send} what="sent" />
      <div className="form__actions">
        <button type="button" className="btn btn--secondary" onClick={onDone}>Cancel</button>
        <SendButton send={send} label="Send to PM" busyLabel="Sending…" />
      </div>
    </form>
  )
}
