import { useState } from 'react'
import Icon from '../../components/ui/Icon.jsx'
import Modal from '../../components/ui/Modal.jsx'
import { SendButton, SendError } from '../../components/ui/useSend.jsx'
import { formatShort } from '../../lib/dates.js'

const REASON_MAX = 200
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`

/**
 * Warning before an assignment takes someone over 100% (PRD Module 4). Per person: the peak, the
 * days over and the weeks over, and the largest share that still fits. The options: lower a share
 * to what fits, go back to the form, or assign anyway with an optional reason, which is kept on
 * the assignment line.
 */
export default function OverloadWarning({ over, editing, send, onLower, onBack, onConfirm }) {
  const open = over.length > 0
  const names = over.map(o => o.person.name.split(' ')[0])
  return (
    <Modal open={open} onClose={onBack} eyebrow="Over capacity"
      title={open ? `${names.length === 1 ? names[0] : `${names.length} people`} would go over 100%` : ''}>
      {open ? <WarningBody over={over} editing={editing} send={send} onLower={onLower} onBack={onBack} onConfirm={onConfirm} /> : null}
    </Modal>
  )
}

function WarningBody({ over, editing, send, onLower, onBack, onConfirm }) {
  const [reason, setReason] = useState('')
  const tooLong = reason.trim().length > REASON_MAX

  return (
    <form className="form rs-overload" noValidate onSubmit={event => {
      event.preventDefault()
      if (tooLong) {
        event.target.querySelector('textarea')?.focus()
        return
      }
      onConfirm(reason)
    }}>
      <p className="hint field--wide">
        Their other assignments already take part of these days. Over 100% means more hours than they work, so something slips unless the work is shared or moved.
      </p>

      <ul className="rs-overload__list field--wide">
        {over.map(o => (
          <li key={o.person.id} className="rs-overload__item">
            <div className="rs-overload__head">
              <span className="rs-person">{o.person.name}</span>
              <span className="rs-overload__peak">
                <Icon name="triangle-alert" />
                Up to {o.peak}%
              </span>
            </div>
            <p className="meta-text">
              At {o.percent}% they go over on {o.overDays} of {plural(o.workDays, 'work day')}, highest on {formatShort(o.peakDay)}.
              {o.weeks.length ? ` Weeks over 100%: ${o.weeks.map(w => `${formatShort(w.monday)} (${w.percent}%)`).join(', ')}.` : ' Each week still averages 100% or under.'}
            </p>
            <div className="rs-overload__fix">
              {o.fit >= 5 ? (
                <button type="button" className="btn btn--secondary btn--sm" onClick={() => onLower(o.person.id, o.fit)}>
                  <Icon name="arrow-down" />
                  Lower to {o.fit}%
                </button>
              ) : null}
              <span className="hint">
                {o.fit >= 5 ? `${o.fit}% is the most that fits every day of the period.` : 'No room left on some days of this period; shorten it or pick someone else.'}
              </span>
            </div>
          </li>
        ))}
      </ul>

      <label className={'field field--wide' + (tooLong ? ' field--invalid' : '')}>
        <span className="field__label">Why assign anyway? (optional)</span>
        <textarea className="input" rows={2} value={reason} onChange={e => setReason(e.target.value)} aria-invalid={tooLong || undefined} aria-describedby="ov-note-reason" />
        <span id="ov-note-reason" className={tooLong ? 'field__error' : 'hint'}>
          {tooLong ? `At most ${REASON_MAX} characters; now ${reason.trim().length}.` : 'Kept on the assignment line, like: overtime agreed for the go-live week'}
        </span>
      </label>

      <SendError send={send} />
      <div className="form__actions">
        <button type="button" className="btn btn--secondary" onClick={onBack}>
          <Icon name="arrow-left" />
          Go back
        </button>
        <SendButton send={send} className="btn btn--danger" icon="triangle-alert" label={editing ? 'Save anyway' : 'Assign anyway'} />
      </div>
    </form>
  )
}
