import { useState } from 'react'
import Modal from '../../components/ui/Modal.jsx'
import { DOC_STEPS } from '../../data/dailyProgress.js'
import { formatShort, toDate } from '../../lib/dates.js'
import { editableUntil, openDays, resultErrors, stepName } from '../../lib/dailyProgress.js'
import { recordDocResult } from '../../store/actions.js'
import { SendButton, SendError, useSend } from '../../components/ui/useSend.jsx'

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

/**
 * Side panel to record the day's progress on a document plan: which steps of a function (start,
 * finish, IS review, user review) were done on the day. A result can be set or taken back until the
 * next work day (H+1); older results stay as they are.
 */
export default function ResultForm({ open, onClose, plan, phaseLabel, today, initialNo, onAsk }) {
  return (
    <Modal side open={open} onClose={onClose} eyebrow={`${phaseLabel} daily plan`} title="Record progress">
      {open ? <ResultFields plan={plan} today={today} initialNo={initialNo} onDone={onClose} onAsk={onAsk} /> : null}
    </Modal>
  )
}

function ResultFields({ plan, today, initialNo, onDone, onAsk }) {
  const days = openDays(today)
  const firstOpen = plan.functions.find(f => DOC_STEPS.some(s => f.plan[s.id] && !f.result[s.id]))
  const [no, setNo] = useState(initialNo ?? firstOpen?.no ?? plan.functions[0].no)
  const [date, setDate] = useState(today)
  const fn = plan.functions.find(f => f.no === Number(no))
  const [result, setResult] = useState(fn.result)
  const [tried, setTried] = useState(false)
  const send = useSend(`result:${plan.id}`)
  const errors = tried ? resultErrors(result) : {}

  const pick = value => {
    setNo(value)
    setResult(plan.functions.find(f => f.no === Number(value)).result)
    setTried(false)
  }
  const locked = step => Boolean(fn.result[step]) && today > editableUntil(fn.result[step])
  const toggle = (step, checked) => setResult({ ...result, [step]: checked ? date : null })
  const changeDate = value => {
    setDate(value)
    // Steps ticked in this panel move to the new day; results already there stay.
    setResult(Object.fromEntries(DOC_STEPS.map(s => [s.id, result[s.id] && result[s.id] !== fn.result[s.id] ? value : result[s.id]])))
  }

  const submit = event => {
    event.preventDefault()
    setTried(true)
    const found = resultErrors(result)
    if (Object.keys(found).length) {
      requestAnimationFrame(() => event.target.querySelector('[aria-invalid="true"]')?.focus())
      return
    }
    const changed = DOC_STEPS.filter(s => (result[s.id] ?? null) !== (fn.result[s.id] ?? null))
    if (!changed.length) {
      onDone()
      return
    }
    send.run(() => recordDocResult(plan.id, fn.no, Object.fromEntries(changed.map(s => [s.id, result[s.id] ?? null]))) && onDone())
  }

  return (
    <form className="form dp-form" onSubmit={submit} noValidate>
      <p className="form__note">
        Tick the steps done on the day. A result can be changed until the next work day; older results need PM approval.
      </p>
      <label className="field field--wide">
        <span className="field__label">Function</span>
        <select className="input" value={no} onChange={e => pick(e.target.value)}>
          {plan.functions.map(f => <option key={f.no} value={f.no}>{f.no}. {f.name} ({f.code})</option>)}
        </select>
        <span className="hint">Vendor {fn.vendorPic} · User {fn.userPic}</span>
      </label>
      <label className="field field--wide">
        <span className="field__label">Done on</span>
        <select className="input" value={date} onChange={e => changeDate(e.target.value)}>
          {days.map(d => <option key={d} value={d}>{WEEKDAYS[toDate(d).getUTCDay()]} {formatShort(d)}{d === today ? ' (today)' : ''}</option>)}
        </select>
      </label>

      <fieldset className="dp-steps field--wide">
        <legend className="field__label">Steps</legend>
        {DOC_STEPS.map(step => {
          const done = result[step.id]
          const isLocked = locked(step.id)
          const planned = fn.plan[step.id]
          const note = errors[step.id]
            ?? (isLocked ? `Done on ${formatShort(done)}; locked`
              : done ? `Done on ${formatShort(done)}${planned ? `, planned ${formatShort(planned)}` : ''}`
                : planned ? `Planned ${formatShort(planned)}${planned < today ? ', late' : ''}` : 'Not planned')
          const waiting = fn.change?.step === step.id
          return (
            <div key={step.id} className="dp-step-row">
            <label className={'dp-step' + (errors[step.id] ? ' field--invalid' : '') + (isLocked ? ' is-locked' : '')}>
              <input
                type="checkbox"
                checked={Boolean(done)}
                disabled={isLocked}
                onChange={e => toggle(step.id, e.target.checked)}
                aria-invalid={errors[step.id] ? true : undefined}
                aria-describedby={`dp-step-${step.id}`}
              />
              <span className="dp-step__text">
                <span>{step.label}</span>
                <span id={`dp-step-${step.id}`} className={errors[step.id] ? 'field__error' : 'hint'}>
                  {note}
                  {waiting ? `. Change to ${fn.change.to ? formatShort(fn.change.to) : 'not done'} waiting for the PM` : ''}
                </span>
              </span>
            </label>
            {isLocked && !fn.change && onAsk ? (
              <button type="button" className="btn btn--ghost btn--sm dp-step__ask" onClick={() => onAsk(fn.no, step.id)} aria-label={`Ask to change the ${stepName(step)} result`}>
                Ask to change
              </button>
            ) : null}
            </div>
          )
        })}
      </fieldset>

      <SendError send={send} />
      <div className="form__actions">
        <button type="button" className="btn btn--secondary" onClick={onDone}>Cancel</button>
        <SendButton send={send} label="Save progress" />
      </div>
    </form>
  )
}
