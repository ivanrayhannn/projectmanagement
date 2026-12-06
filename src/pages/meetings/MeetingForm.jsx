import { useState } from 'react'
import Icon from '../../components/ui/Icon.jsx'
import Modal, { Field } from '../../components/ui/Modal.jsx'
import { TargetSelect } from '../../components/records/TaskFields.jsx'
import { MEETING_TYPES } from '../../data/meetings.js'
import { TEAM, CURRENT_MEMBER_ID } from '../../data/team.js'
import { parseTargetKey, targetKey } from '../../data/lookup.js'
import { saveMeeting } from '../../store/actions.js'
import { TODAY } from '../../lib/dates.js'

/**
 * Create or edit a meeting. Picking a department adds every stakeholder mapped to it
 * (master data); individual people can then be unticked.
 */
export default function MeetingForm({ open, onClose, db, meeting, initial = {}, onSaved }) {
  const [depts, setDepts] = useState(() => new Set(meeting?.departmentIds ?? initial.departmentIds ?? []))
  const [people, setPeople] = useState(() => new Set(meeting?.stakeholderIds ?? (initial.departmentIds ? db.stakeholders.filter(s => initial.departmentIds.includes(s.departmentId)).map(s => s.id) : [])))
  const [team, setTeam] = useState(() => new Set(meeting?.teamIds ?? [CURRENT_MEMBER_ID]))
  const [error, setError] = useState('')
  const orgs = [...new Set(db.departments.map(d => d.organisation))]

  function toggleDept(id) {
    const next = new Set(depts)
    const members = db.stakeholders.filter(s => s.departmentId === id).map(s => s.id)
    const nextPeople = new Set(people)
    if (next.has(id)) {
      next.delete(id)
      members.forEach(m => nextPeople.delete(m))
    } else {
      next.add(id)
      members.forEach(m => nextPeople.add(m))
    }
    setDepts(next)
    setPeople(nextPeople)
    setError('')
  }

  const toggle = (set, setter, id) => {
    const next = new Set(set)
    if (next.has(id)) next.delete(id)
    else next.add(id)
    setter(next)
    setError('')
  }

  function submit(event) {
    event.preventDefault()
    const values = Object.fromEntries(new FormData(event.currentTarget))
    if (!depts.size) return setError('Pick at least one department.')
    if (!people.size) return setError('Invite at least one stakeholder from the chosen departments.')
    if (values.end <= values.start) return setError('End time must be after the start time.')
    const id = saveMeeting(meeting?.id ?? null, {
      title: values.title,
      type: values.type,
      date: values.date,
      start: values.start,
      end: values.end,
      mode: values.mode,
      location: values.location,
      target: values.target ? parseTargetKey(values.target) : null,
      crId: values.crId || null,
      agenda: values.agenda,
      departmentIds: [...depts],
      // Keep only people whose department is still picked.
      stakeholderIds: [...people].filter(id => depts.has(db.stakeholders.find(s => s.id === id)?.departmentId)),
      teamIds: [...team],
    })
    onSaved?.(id)
    onClose()
  }

  const chosen = db.departments.filter(d => depts.has(d.id))

  return (
    <Modal open={open} onClose={onClose} wide eyebrow={meeting ? meeting.id : 'Meetings'} title={meeting ? 'Edit meeting' : 'New meeting'}>
      <form className="form mt-form" onSubmit={submit}>
        <Field label="Meeting title" wide>
          <input className="input" name="title" required defaultValue={meeting?.title ?? initial.title} placeholder="e.g. Requirement workshop — Payroll" />
        </Field>
        <Field label="Type">
          <select className="input" name="type" defaultValue={meeting?.type ?? initial.type ?? MEETING_TYPES[1]}>
            {MEETING_TYPES.map(t => <option key={t}>{t}</option>)}
          </select>
        </Field>
        <Field label="Date">
          <input className="input" type="date" name="date" required defaultValue={meeting?.date ?? TODAY} />
        </Field>
        <Field label="Start">
          <input className="input" type="time" name="start" required defaultValue={meeting?.start ?? '10:00'} />
        </Field>
        <Field label="End">
          <input className="input" type="time" name="end" required defaultValue={meeting?.end ?? '11:00'} />
        </Field>
        <Field label="Mode">
          <select className="input" name="mode" defaultValue={meeting?.mode ?? 'Online'}>
            <option>Online</option>
            <option>Onsite</option>
            <option>Hybrid</option>
          </select>
        </Field>
        <Field label="Location or link">
          <input className="input" name="location" required defaultValue={meeting?.location} placeholder="Room, address or Teams / Meet link" />
        </Field>
        <Field label="Related to">
          <TargetSelect name="target" includePresales allowEmpty emptyLabel="No project / MA" defaultValue={meeting?.target ? targetKey(meeting.target) : initial.target ? targetKey(initial.target) : ''} />
        </Field>
        <Field label="Change request (optional)">
          <select className="input" name="crId" defaultValue={meeting?.crId ?? initial.crId ?? ''}>
            <option value="">None</option>
            {db.changeRequests.map(cr => <option key={cr.id} value={cr.id}>{cr.id} · {cr.title}</option>)}
          </select>
        </Field>
        <Field label="Agenda" wide hint="One item per line; each item becomes a discussion point in the meeting notes">
          <textarea className="input" name="agenda" required defaultValue={meeting?.agenda ?? initial.agenda} />
        </Field>

        <fieldset className="mt-pick field--wide">
          <legend className="field__label">Departments · {depts.size} picked</legend>
          {orgs.map(org => (
            <div key={org} className="mt-pick__org">
              <span className="hint">{org}</span>
              <div className="mt-chips">
                {db.departments.filter(d => d.organisation === org).map(d => (
                  <button key={d.id} type="button" className="mt-chip" aria-pressed={depts.has(d.id)} onClick={() => toggleDept(d.id)}>
                    {depts.has(d.id) ? <Icon name="square-check" /> : null}
                    <span className="mono-faint">{d.code}</span> {d.name}
                  </button>
                ))}
              </div>
            </div>
          ))}
        </fieldset>

        <fieldset className="mt-pick field--wide">
          <legend className="field__label">Stakeholders · {people.size} invited</legend>
          {chosen.length === 0 ? <p className="hint">Pick a department to see the stakeholders mapped to it.</p> : null}
          <div className="mt-people">
            {chosen.map(d => {
              const members = db.stakeholders.filter(s => s.departmentId === d.id)
              return (
                <div key={d.id} className="mt-people__group">
                  <span className="mt-people__dept"><span className="mono-faint">{d.code}</span> {d.name} <span className="hint">· {d.organisation}</span></span>
                  {members.length === 0 ? <span className="hint">No stakeholders mapped. Add them in Stakeholders &amp; Departments.</span> : null}
                  {members.map(s => (
                    <label key={s.id} className="mt-check">
                      <input type="checkbox" checked={people.has(s.id)} onChange={() => toggle(people, setPeople, s.id)} />
                      <span><strong>{s.name}</strong> <span className="mono-faint">{s.position}</span></span>
                    </label>
                  ))}
                </div>
              )
            })}
          </div>
        </fieldset>

        <fieldset className="mt-pick field--wide">
          <legend className="field__label">DX team · {team.size}</legend>
          <div className="mt-chips">
            {TEAM.map(m => (
              <label key={m.id} className="mt-check mt-check--inline">
                <input type="checkbox" checked={team.has(m.id)} onChange={() => toggle(team, setTeam, m.id)} />
                <span>{m.name} <span className="mono-faint">{m.role}</span></span>
              </label>
            ))}
          </div>
        </fieldset>

        {error ? <p className="form__note mt-error" role="alert"><Icon name="triangle-alert" />{error}</p> : null}
        <div className="form__actions">
          <button type="button" className="btn btn--secondary" onClick={onClose}>Cancel</button>
          <button type="submit" className="btn btn--primary">{meeting ? 'Save meeting' : 'Schedule meeting'}</button>
        </div>
      </form>
    </Modal>
  )
}
