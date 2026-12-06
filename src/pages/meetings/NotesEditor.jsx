import { useState } from 'react'
import Icon from '../../components/ui/Icon.jsx'
import Modal, { Field } from '../../components/ui/Modal.jsx'
import { describePerson, meetingPeople } from '../../data/people.js'
import { saveMeetingNotes } from '../../store/actions.js'

function blankNotes(meeting) {
  const people = meetingPeople(meeting)
  return {
    attendance: Object.fromEntries(people.map(k => [k, 'present'])),
    summary: '',
    // One discussion point per agenda line, so the notes follow the agenda.
    discussion: meeting.agenda.split('\n').map(line => line.trim()).filter(Boolean).map(topic => ({ topic, detail: '' })),
    decisions: [''],
    actions: [],
    nextMeeting: '',
  }
}

/** Meeting notes (minutes of meeting): attendance, summary, discussion, decisions and action items. */
export default function NotesEditor({ open, onClose, db, meeting }) {
  const [notes, setNotes] = useState(() => structuredClone(meeting.notes ?? blankNotes(meeting)))
  const [error, setError] = useState('')
  const people = meetingPeople(meeting).map(k => describePerson(db, k))
  const set = patch => setNotes(n => ({ ...n, ...patch }))
  const setItem = (list, i, patch) => set({ [list]: notes[list].map((item, k) => (k === i ? (typeof item === 'string' ? patch : { ...item, ...patch }) : item)) })
  const remove = (list, i) => set({ [list]: notes[list].filter((_, k) => k !== i) })

  function save(final) {
    // New action items get the next free id (A1, A2, …); kept ones keep theirs.
    let last = Math.max(0, ...notes.actions.filter(a => a.id).map(a => Number(a.id.slice(1)) || 0))
    const clean = {
      ...notes,
      discussion: notes.discussion.filter(d => d.topic.trim() || d.detail.trim()),
      decisions: notes.decisions.map(d => d.trim()).filter(Boolean),
      actions: notes.actions.filter(a => a.text.trim()).map(a => ({ status: 'open', taskId: null, ...a, id: a.id ?? `A${++last}` })),
    }
    if (final) {
      if (!clean.summary.trim()) return setError('Write a summary before finalising.')
      const incomplete = clean.actions.find(a => !a.owner || !a.due)
      if (incomplete) return setError(`Action “${incomplete.text}” needs an owner and a due date.`)
    }
    saveMeetingNotes(meeting.id, clean, final)
    onClose()
  }

  return (
    <Modal open={open} onClose={onClose} wide eyebrow={`${meeting.id} · ${meeting.title}`} title={meeting.notes ? 'Edit meeting notes' : 'Create meeting notes'}>
      <form className="form mt-notes" onSubmit={e => e.preventDefault()}>
        <fieldset className="mt-pick field--wide">
          <legend className="field__label">Attendance · {Object.values(notes.attendance).filter(v => v === 'present').length} of {people.length} present</legend>
          <div className="mt-attend">
            {people.map(p => {
              const present = notes.attendance[p.key] !== 'absent'
              return (
                <label key={p.key} className="mt-check">
                  <input type="checkbox" checked={present} onChange={() => set({ attendance: { ...notes.attendance, [p.key]: present ? 'absent' : 'present' } })} />
                  <span><strong>{p.name}</strong> <span className="mono-faint">{p.detail}</span></span>
                </label>
              )
            })}
          </div>
        </fieldset>

        <Field label="Summary" wide>
          <textarea className="input" value={notes.summary} onChange={e => { set({ summary: e.target.value }); setError('') }} placeholder="Outcome of the meeting in two or three sentences" />
        </Field>

        <fieldset className="mt-pick field--wide">
          <legend className="field__label">Discussion points</legend>
          {notes.discussion.map((d, i) => (
            <div key={i} className="mt-row mt-row--discussion">
              <input className="input" aria-label={`Topic ${i + 1}`} value={d.topic} onChange={e => setItem('discussion', i, { topic: e.target.value })} placeholder="Topic" />
              <textarea className="input" aria-label={`Notes for topic ${i + 1}`} value={d.detail} onChange={e => setItem('discussion', i, { detail: e.target.value })} placeholder="What was discussed" />
              <button type="button" className="icon-btn" aria-label={`Remove topic ${i + 1}`} onClick={() => remove('discussion', i)}><Icon name="trash-2" /></button>
            </div>
          ))}
          <button type="button" className="btn btn--ghost btn--sm" onClick={() => set({ discussion: [...notes.discussion, { topic: '', detail: '' }] })}>
            <Icon name="plus" />
            Add discussion point
          </button>
        </fieldset>

        <fieldset className="mt-pick field--wide">
          <legend className="field__label">Decisions</legend>
          {notes.decisions.map((d, i) => (
            <div key={i} className="mt-row">
              <input className="input" aria-label={`Decision ${i + 1}`} value={d} onChange={e => setItem('decisions', i, e.target.value)} placeholder="What was agreed" />
              <button type="button" className="icon-btn" aria-label={`Remove decision ${i + 1}`} onClick={() => remove('decisions', i)}><Icon name="trash-2" /></button>
            </div>
          ))}
          <button type="button" className="btn btn--ghost btn--sm" onClick={() => set({ decisions: [...notes.decisions, ''] })}>
            <Icon name="plus" />
            Add decision
          </button>
        </fieldset>

        <fieldset className="mt-pick field--wide">
          <legend className="field__label">Action items</legend>
          {notes.actions.map((a, i) => (
            <div key={i} className="mt-row mt-row--action">
              <input className="input" aria-label={`Action ${i + 1}`} value={a.text} onChange={e => setItem('actions', i, { text: e.target.value })} placeholder="What needs to be done" />
              <select className="input" aria-label={`Owner of action ${i + 1}`} value={a.owner ?? ''} onChange={e => { setItem('actions', i, { owner: e.target.value }); setError('') }}>
                <option value="">Owner</option>
                {people.map(p => <option key={p.key} value={p.key}>{p.name}</option>)}
              </select>
              <input className="input" type="date" aria-label={`Due date of action ${i + 1}`} value={a.due ?? ''} onChange={e => { setItem('actions', i, { due: e.target.value }); setError('') }} />
              <button type="button" className="icon-btn" aria-label={`Remove action ${i + 1}`} onClick={() => remove('actions', i)}><Icon name="trash-2" /></button>
            </div>
          ))}
          <button type="button" className="btn btn--ghost btn--sm" onClick={() => set({ actions: [...notes.actions, { text: '', owner: '', due: meeting.date, status: 'open', taskId: null }] })}>
            <Icon name="plus" />
            Add action item
          </button>
        </fieldset>

        <Field label="Next meeting (optional)">
          <input className="input" type="date" value={notes.nextMeeting ?? ''} onChange={e => set({ nextMeeting: e.target.value })} />
        </Field>

        {error ? <p className="form__note mt-error" role="alert"><Icon name="triangle-alert" />{error}</p> : null}
        <div className="form__actions">
          <button type="button" className="btn btn--secondary" onClick={onClose}>Cancel</button>
          <button type="button" className="btn btn--secondary" onClick={() => save(false)}>Save draft</button>
          <button type="button" className="btn btn--primary" onClick={() => save(true)}>
            <Icon name="badge-check" />
            Save &amp; finalise
          </button>
        </div>
      </form>
    </Modal>
  )
}
