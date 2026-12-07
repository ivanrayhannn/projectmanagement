import { useState } from 'react'
import Icon from '../../components/ui/Icon.jsx'
import Modal from '../../components/ui/Modal.jsx'
import Segmented from '../../components/ui/Segmented.jsx'
import { SendButton, SendError, useSend } from '../../components/ui/useSend.jsx'
import { TODAY, formatDate } from '../../lib/dates.js'
import { INHOUSE_COMPANY, NAME_MAX, SKILLS_MAX, SKILL_MAX, allocationState, isActive, manpowerErrors, parseSkills } from '../../lib/resources.js'
import { saveManpower, setManpowerActive } from '../../store/actions.js'

const TYPE_OPTIONS = [
  { value: 'inhouse', label: 'In-house' },
  { value: 'vendor', label: 'Vendor' },
]
const FIELDS = { name: 'name', role: 'role', type: 'type', company: 'company', skills: 'skills', hoursPerDay: 'hours per day' }
const REASON_MAX = 200
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`

/**
 * Side panel to add a person to the master manpower list or change one (PRD Module 4): name, role,
 * in-house or vendor with the company, skills and hours per day. A person who is listed can be
 * deactivated here; their assignments stay.
 */
export default function ManpowerForm({ open, onClose, person, manpower, allocations }) {
  return (
    <Modal side open={open} onClose={onClose} eyebrow="Resources · Manpower" title={person ? `Edit ${person.name}` : 'Add person'}>
      {open ? <ManpowerFields person={person} manpower={manpower} allocations={allocations} onDone={onClose} /> : null}
    </Modal>
  )
}

function ManpowerFields({ person, manpower, allocations, onDone }) {
  const [draft, setDraft] = useState(() => ({
    id: person?.id,
    name: person?.name ?? '',
    role: person?.role ?? '',
    type: person?.type ?? 'inhouse',
    company: person?.company ?? INHOUSE_COMPANY,
    skills: person?.skills.join(', ') ?? '',
    hoursPerDay: person ? String(person.hoursPerDay) : '8',
  }))
  const [errors, setErrors] = useState({})
  const [tried, setTried] = useState(false)
  const [confirming, setConfirming] = useState(false)
  const send = useSend(person ? `manpower:${person.id}` : 'manpower:new')

  const change = (field, value) => {
    const next = { ...draft, [field]: value }
    // The DX team is the in-house company; a vendor needs its own.
    if (field === 'type' && value === 'vendor' && draft.company === INHOUSE_COMPANY) next.company = ''
    if (field === 'type' && value === 'inhouse' && !draft.company.trim()) next.company = INHOUSE_COMPANY
    setDraft(next)
    send.clear()
    if (tried) setErrors(manpowerErrors(next, manpower))
  }

  const submit = event => {
    event.preventDefault()
    const found = manpowerErrors(draft, manpower)
    setTried(true)
    setErrors(found)
    if (Object.keys(found).length) {
      requestAnimationFrame(() => event.target.querySelector('[aria-invalid="true"]')?.focus())
      return
    }
    send.run(() => saveManpower(draft) && onDone())
  }

  const roles = [...new Set(manpower.map(m => m.role))].sort((x, y) => x.localeCompare(y))
  const vendors = [...new Set(manpower.filter(m => m.type === 'vendor').map(m => m.company))].sort((x, y) => x.localeCompare(y))
  const skills = parseSkills(draft.skills)
  const name = draft.name.trim()

  const field = (key, label, control, note, wide = false) => (
    <label className={'field' + (wide ? ' field--wide' : '') + (errors[key] ? ' field--invalid' : '')}>
      <span className="field__label">{label}</span>
      {control}
      <span id={`mp-note-${key}`} className={errors[key] ? 'field__error' : 'hint'}>{errors[key] ?? note}</span>
    </label>
  )
  const props = key => ({
    'aria-invalid': errors[key] ? true : undefined,
    'aria-describedby': `mp-note-${key}`,
  })

  return (
    <div className="rs-formwrap">
      {person && !isActive(person) ? (
        <InactiveNote person={person} onDone={onDone} />
      ) : null}

      <form className="form rs-form" onSubmit={submit} noValidate>
        {field('name', 'Name', (
          <input className="input" autoComplete="off" maxLength={NAME_MAX + 20} value={draft.name} onChange={e => change('name', e.target.value)} {...props('name')} />
        ), 'Full name, as on the timesheet', true)}

        {field('role', 'Role', (
          <>
            <input className="input" list="mp-roles" autoComplete="off" value={draft.role} onChange={e => change('role', e.target.value)} {...props('role')} />
            <datalist id="mp-roles">{roles.map(r => <option key={r} value={r} />)}</datalist>
          </>
        ), 'What they do on projects')}

        {field('hoursPerDay', 'Hours per day', (
          <input className="input" type="number" inputMode="decimal" min="1" max="12" step="0.5" value={draft.hoursPerDay} onChange={e => change('hoursPerDay', e.target.value)} {...props('hoursPerDay')} />
        ), 'Working hours on a work day, 1 to 12. Load is counted against these.')}

        <div className="field field--wide">
          <span className="field__label">Works for</span>
          <Segmented label="Works for" options={TYPE_OPTIONS} value={draft.type} onChange={value => change('type', value)} />
          <span className={errors.type ? 'field__error' : 'hint'}>{errors.type ?? (draft.type === 'inhouse' ? 'Employee of the DX team' : 'Contracted through a vendor company')}</span>
        </div>

        {field('company', draft.type === 'vendor' ? 'Vendor company' : 'Company', (
          <>
            <input className="input" list={draft.type === 'vendor' ? 'mp-vendors' : undefined} autoComplete="off" value={draft.company} onChange={e => change('company', e.target.value)} {...props('company')} />
            <datalist id="mp-vendors">{vendors.map(v => <option key={v} value={v} />)}</datalist>
          </>
        ), draft.type === 'vendor' ? (vendors.length ? `Pick a listed vendor or type a new one` : 'The company they are contracted through') : `Left empty, it is ${INHOUSE_COMPANY}`, true)}

        {field('skills', 'Skills', (
          <input className="input" autoComplete="off" value={draft.skills} onChange={e => change('skills', e.target.value)} {...props('skills')} />
        ), `Separate with commas; ${SKILLS_MAX} at most, each up to ${SKILL_MAX} characters`, true)}

        <div className="field--wide rs-skillpreview" aria-live="polite">
          {skills.length ? (
            <ul className="rs-skills" aria-label="Skills as they will show">
              {skills.map(s => <li key={s} className={s.length > SKILL_MAX ? 'is-bad' : undefined}>{s}</li>)}
            </ul>
          ) : <span className="hint">No skills yet.</span>}
          <span className="hint">{plural(skills.length, 'skill')}</span>
        </div>

        <SendError send={send} />
        {confirming ? null : (
          <div className="form__actions rs-form__actions">
            {person && isActive(person) ? (
              <button type="button" className="btn btn--ghost rs-form__deactivate" onClick={() => setConfirming(true)}>
                <Icon name="user-round-x" />
                Deactivate
              </button>
            ) : null}
            <button type="button" className="btn btn--secondary" onClick={onDone}>Cancel</button>
            <SendButton send={send} label={person ? 'Save changes' : `Add ${name && !errors.name ? name.split(' ')[0] : 'person'}`} />
          </div>
        )}
        <span className="sr-only" role="status">{tried && Object.keys(errors).length ? `${Object.keys(errors).length} ${Object.keys(errors).length === 1 ? 'field needs' : 'fields need'} a fix: ${Object.keys(FIELDS).filter(f => errors[f]).map(f => FIELDS[f]).join(', ')}.` : ''}</span>
      </form>

      {confirming ? (
        <Deactivate person={person} allocations={allocations} onCancel={() => setConfirming(false)} onDone={onDone} />
      ) : null}
    </div>
  )
}

/** Confirm a deactivation: how many assignments the person still has, and an optional reason. */
function Deactivate({ person, allocations, onCancel, onDone }) {
  const [reason, setReason] = useState('')
  const send = useSend(`manpower:deactivate:${person.id}`)
  const own = allocations.filter(a => a.person === person.id)
  const active = own.filter(a => allocationState(a, TODAY) === 'active').length
  const upcoming = own.filter(a => allocationState(a, TODAY) === 'upcoming').length
  const open = active + upcoming
  const tooLong = reason.trim().length > REASON_MAX

  const submit = event => {
    event.preventDefault()
    if (tooLong) {
      event.target.querySelector('textarea')?.focus()
      return
    }
    send.run(() => setManpowerActive(person.id, false, reason) && onDone())
  }

  return (
    <form className="form rs-confirm" onSubmit={submit} noValidate aria-labelledby="mp-deactivate-title">
      <div className="rs-confirm__head field--wide">
        <h3 id="mp-deactivate-title" className="rs-confirm__title">Deactivate {person.name}?</h3>
        {open ? (
          <p className="rs-confirm__warn" role="note">
            <Icon name="triangle-exclamation-point" />
            <span>
              {[active ? `${plural(active, 'active assignment')}` : null, upcoming ? `${plural(upcoming, 'upcoming assignment')}` : null].filter(Boolean).join(' and ')} still {open === 1 ? 'names' : 'name'} {person.name.split(' ')[0]}.
              They stay on the projects, so hand the work to someone else in the assignments.
            </span>
          </p>
        ) : (
          <p className="hint">{person.name.split(' ')[0]} has no active or upcoming assignments.</p>
        )}
        <p className="hint">They leave the load heatmap and can no longer be picked for new work. Their history stays, and they can be made active again.</p>
      </div>
      <label className={'field field--wide' + (tooLong ? ' field--invalid' : '')}>
        <span className="field__label">Reason (optional)</span>
        <textarea className="input" rows={2} value={reason} onChange={e => { setReason(e.target.value); send.clear() }} aria-invalid={tooLong || undefined} aria-describedby="mp-note-reason" />
        <span id="mp-note-reason" className={tooLong ? 'field__error' : 'hint'}>
          {tooLong ? `At most ${REASON_MAX} characters; now ${reason.trim().length}.` : 'Like: contract ended, moved to another team'}
        </span>
      </label>
      <SendError send={send} what="deactivated" />
      <div className="form__actions">
        <button type="button" className="btn btn--secondary" onClick={onCancel}>Keep active</button>
        <SendButton send={send} className="btn btn--danger" icon="user-round-x" label="Deactivate" busyLabel="Deactivating…" />
      </div>
    </form>
  )
}

/** Shown when editing someone who is inactive: since when, why, and a way back. */
function InactiveNote({ person, onDone }) {
  const send = useSend(`manpower:reactivate:${person.id}`)
  return (
    <div className="rs-inactive-note" role="note">
      <Icon name="user-round-x" />
      <div>
        <p>
          <strong>Inactive since {formatDate(person.inactiveSince)}.</strong>{' '}
          {person.inactiveReason ? person.inactiveReason : 'No reason given.'}
        </p>
        <SendError send={send} what="reactivated" />
        <SendButton send={send} type="button" className="btn btn--secondary btn--sm" icon="user-round-check" label="Reactivate" busyLabel="Reactivating…"
          onClick={() => send.run(() => setManpowerActive(person.id, true) && onDone())} />
      </div>
    </div>
  )
}
