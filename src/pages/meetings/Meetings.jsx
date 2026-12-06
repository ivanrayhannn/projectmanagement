import { Fragment, useState } from 'react'
import Icon from '../../components/ui/Icon.jsx'
import Avatar from '../../components/ui/Avatar.jsx'
import PageHeader from '../../components/ui/PageHeader.jsx'
import Segmented from '../../components/ui/Segmented.jsx'
import Tag from '../../components/ui/Tag.jsx'
import TargetLink from '../../components/ui/TargetLink.jsx'
import NewTaskModal from '../../components/records/NewTaskModal.jsx'
import MeetingForm from './MeetingForm.jsx'
import NotesEditor from './NotesEditor.jsx'
import { downloadMom } from './mom.js'
import { MEETING_STATUS } from '../../data/meetings.js'
import { describePerson, memberKey, stakeholderKey } from '../../data/people.js'
import { memberById } from '../../data/lookup.js'
import { useDb } from '../../store/db.js'
import { cancelMeeting, updateActionItem } from '../../store/actions.js'
import { formatLong, formatShort, TODAY } from '../../lib/dates.js'
import { setHashParams, useHashRoute } from '../../lib/useHashRoute.js'
import './meetings.css'

/** Status shown for a meeting: cancelled, notes final / draft, notes due (held, no notes) or scheduled. */
export function meetingState(m) {
  if (m.status === 'cancelled') return 'cancelled'
  if (m.notes?.status === 'final') return 'done'
  if (m.notes) return 'draft'
  return m.date <= TODAY ? 'notes-due' : 'scheduled'
}

const FILTERS = [
  { value: 'all', label: 'All' },
  { value: 'scheduled', label: 'Upcoming' },
  { value: 'notes-due', label: 'Notes due' },
  { value: 'draft', label: 'Notes draft' },
  { value: 'done', label: 'Notes final' },
]

/** Route "/meetings": meetings with invited departments and stakeholders, and their meeting notes (MoM). */
export default function Meetings() {
  const db = useDb()
  const { params } = useHashRoute()
  const status = params.get('status') ?? 'all'
  const department = params.get('department') ?? 'all'
  const [form, setForm] = useState(null) // { meetingId } | { initial }
  const [editingNotes, setEditingNotes] = useState(false)
  const [taskFor, setTaskFor] = useState(null) // action item

  const byDept = db.meetings.filter(m => department === 'all' || m.departmentIds.includes(department))
  const rows = byDept
    .filter(m => status === 'all' || meetingState(m) === status)
    .sort((a, b) => (a.date === b.date ? a.start.localeCompare(b.start) : b.date.localeCompare(a.date)))
  const selected = db.meetings.find(m => m.id === params.get('id')) ?? rows[0] ?? db.meetings[0]
  const options = FILTERS.map(f => ({ ...f, count: f.value === 'all' ? byDept.length : byDept.filter(m => meetingState(m) === f.value).length }))
  const openActions = db.meetings.flatMap(m => m.notes?.actions ?? []).filter(a => a.status !== 'done').length
  const notesDue = db.meetings.filter(m => meetingState(m) === 'notes-due').length

  return (
    <main className="page">
      <div className="layout-stack">
        <PageHeader
          eyebrow="Collaboration · Meetings"
          eyebrowIcon="calendar-clock"
          title="Meetings & Notes"
          summary={`${db.meetings.filter(m => meetingState(m) === 'scheduled').length} upcoming · ${notesDue} waiting for notes · ${openActions} open action items`}
          actions={
            <>
              <a className="btn btn--secondary" href="#/stakeholders">
                <Icon name="building-2" />
                Stakeholders
              </a>
              <button type="button" className="btn btn--primary" onClick={() => setForm({ initial: department !== 'all' ? { departmentIds: [department] } : {} })}>
                <Icon name="plus" />
                New meeting
              </button>
            </>
          }
        />

        <div className="split">
          <section className="card mt-list" aria-labelledby="mt-list-title">
            <div className="panel-head">
              <div className="panel-head__text">
                <h2 id="mt-list-title" className="card-title">Meetings</h2>
                <span className="hint">Select a meeting to see who is invited and its notes</span>
              </div>
              <select className="select-field" aria-label="Department" value={department} onChange={e => setHashParams({ department: e.target.value === 'all' ? null : e.target.value })}>
                <option value="all">All departments</option>
                {db.departments.map(d => <option key={d.id} value={d.id}>{d.code} · {d.name} ({d.organisation})</option>)}
              </select>
            </div>
            <div className="mt-filters">
              <Segmented label="Meeting status" options={options} value={status} onChange={value => setHashParams({ status: value === 'all' ? null : value })} />
            </div>
            <div className="table-scroll">
              <table className="data-table">
                <thead>
                  <tr>
                    <th scope="col" className="label-mono">When</th>
                    <th scope="col" className="label-mono">Meeting</th>
                    <th scope="col" className="label-mono">Departments</th>
                    <th scope="col" className="label-mono num">People</th>
                    <th scope="col" className="label-mono">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.length === 0 ? <tr><td colSpan={5} className="empty">No meetings here.</td></tr> : null}
                  {rows.map(m => {
                    const state = MEETING_STATUS[meetingState(m)]
                    return (
                      <tr key={m.id} className="data-row" aria-current={m.id === selected?.id ? 'true' : undefined} onClick={() => setHashParams({ id: m.id })}>
                        <td className="mt-when">
                          <strong>{formatShort(m.date)}</strong>
                          <span className="mono-faint">{m.start}–{m.end}</span>
                        </td>
                        <td>
                          <button type="button" className="mt-title" onClick={e => { e.stopPropagation(); setHashParams({ id: m.id }) }}>{m.title}</button>
                          <span className="mono-faint">{m.id} · {m.type} · {m.mode}</span>
                        </td>
                        <td>
                          <span className="mt-depts">
                            {m.departmentIds.map(id => db.departments.find(d => d.id === id)).filter(Boolean).map(d => (
                              <span key={d.id} className="tag status-pill tone-neutral" title={`${d.name} — ${d.organisation}`}>{d.code}</span>
                            ))}
                          </span>
                        </td>
                        <td className="num mono">{m.stakeholderIds.length + m.teamIds.length}</td>
                        <td><Tag tone={state.tone}>{state.label}</Tag></td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          </section>

          {selected ? <MeetingDetail db={db} meeting={selected} onEdit={() => setForm({ meetingId: selected.id })} onNotes={() => setEditingNotes(true)} onCreateTask={setTaskFor} /> : null}
        </div>
      </div>

      {form ? (
        <MeetingForm
          open
          db={db}
          meeting={form.meetingId ? db.meetings.find(m => m.id === form.meetingId) : null}
          initial={form.initial}
          onClose={() => setForm(null)}
          onSaved={id => setHashParams({ id, status: null })}
        />
      ) : null}

      {editingNotes && selected ? <NotesEditor open db={db} meeting={selected} onClose={() => setEditingNotes(false)} /> : null}

      <NewTaskModal
        open={Boolean(taskFor)}
        onClose={() => setTaskFor(null)}
        initial={taskFor ? {
          title: taskFor.action.text,
          target: taskFor.meeting.target && taskFor.meeting.target.type !== 'presales' ? taskFor.meeting.target : undefined,
          assignee: taskFor.action.owner?.startsWith('tm:') ? taskFor.action.owner.slice(3) : undefined,
          due: taskFor.action.due,
        } : undefined}
        onCreated={task => updateActionItem(taskFor.meeting.id, taskFor.action.id, { taskId: task.id })}
      />
    </main>
  )
}

function MeetingDetail({ db, meeting, onEdit, onNotes, onCreateTask }) {
  const state = meetingState(meeting)
  const notes = meeting.notes
  const cancelled = meeting.status === 'cancelled'
  const groups = meeting.departmentIds.map(id => db.departments.find(d => d.id === id)).filter(Boolean).map(d => ({
    key: d.id,
    title: d.name,
    sub: d.organisation,
    people: meeting.stakeholderIds.map(id => db.stakeholders.find(s => s.id === id)).filter(s => s && s.departmentId === d.id).map(s => ({ key: stakeholderKey(s.id), name: s.name, detail: s.position })),
  }))
  groups.push({ key: 'dx', title: 'DX Team', sub: 'Delivery', people: meeting.teamIds.map(id => memberById[id]).filter(Boolean).map(m => ({ key: memberKey(m.id), name: m.name, detail: m.role })) })
  const cr = meeting.crId ? db.changeRequests.find(c => c.id === meeting.crId) : null

  return (
    <article className="detail-card" aria-live="polite">
      <div className="wrap-row">
        <Tag tone={MEETING_STATUS[state].tone}>{MEETING_STATUS[state].label}</Tag>
        <span className="mono-faint">{meeting.id} · {meeting.type}</span>
      </div>
      <h2 className="card-title">{meeting.title}</h2>
      <dl className="detail-list">
        <dt>When</dt><dd>{formatLong(meeting.date)} · {meeting.start}–{meeting.end}</dd>
        <dt>Where</dt><dd><span className="mt-where"><Icon name={meeting.mode === 'Onsite' ? 'map-pin' : 'video'} />{meeting.mode} · {meeting.location}</span></dd>
        <dt>Related to</dt><dd><TargetLink target={meeting.target} /></dd>
        {cr ? <><dt>Change request</dt><dd><a className="link-chip" href={`#/change-requests?id=${cr.id}`}><Icon name="file-diff" /><span className="mono-faint">{cr.id}</span><span>{cr.title}</span></a></dd></> : null}
        <dt>Organizer</dt><dd>{memberById[meeting.organizer]?.name}</dd>
      </dl>

      <div className="action-row">
        {!cancelled ? (
          <button type="button" className={'btn btn--sm ' + (notes ? 'btn--secondary' : 'btn--primary')} onClick={onNotes}>
            <Icon name="notebook-pen" />
            {notes ? 'Edit meeting notes' : 'Create meeting notes'}
          </button>
        ) : null}
        {notes ? (
          <button type="button" className="btn btn--secondary btn--sm" onClick={() => downloadMom(db, meeting)}>
            <Icon name="download" />
            Download MoM (.doc)
          </button>
        ) : null}
        <button type="button" className="btn btn--ghost btn--sm" onClick={onEdit}>
          <Icon name="pencil" />
          Edit meeting
        </button>
        {!notes ? (
          <button type="button" className="btn btn--ghost btn--sm" onClick={() => cancelMeeting(meeting.id, !cancelled)}>
            <Icon name={cancelled ? 'history' : 'x'} />
            {cancelled ? 'Restore' : 'Cancel meeting'}
          </button>
        ) : null}
      </div>

      <div className="mt-section">
        <h3 className="label-mono section-label">Agenda</h3>
        <ol className="mt-agenda">
          {meeting.agenda.split('\n').filter(Boolean).map((item, i) => <li key={i}>{item}</li>)}
        </ol>
      </div>

      <div className="mt-section">
        <h3 className="label-mono section-label">Participants · {meeting.stakeholderIds.length + meeting.teamIds.length}{notes ? ` · ${Object.values(notes.attendance).filter(v => v === 'present').length} present` : ''}</h3>
        {groups.map(g => (
          <div key={g.key} className="mt-group">
            <span className="mt-group__title"><strong>{g.title}</strong> <span className="hint">{g.sub}</span></span>
            <ul className="mt-group__people">
              {g.people.map(p => (
                <li key={p.key}>
                  <Avatar name={p.name} size="sm" />
                  <span className="mt-group__text">
                    <span>{p.name}</span>
                    <span className="mono-faint">{p.detail}</span>
                  </span>
                  {notes ? (notes.attendance[p.key] === 'absent' ? <Tag tone="neutral">Absent</Tag> : <Tag tone="positive">Present</Tag>) : null}
                </li>
              ))}
              {g.people.length === 0 ? <li className="hint">Nobody from this department.</li> : null}
            </ul>
          </div>
        ))}
      </div>

      {notes ? (
        <div className="mt-section mt-notes-view">
          <div className="wrap-row">
            <h3 className="label-mono section-label">Meeting notes</h3>
            <Tag tone={notes.status === 'final' ? 'positive' : 'neutral'}>{notes.status === 'final' ? 'Final' : 'Draft'}</Tag>
            <span className="mono-faint">{formatShort(notes.updated)} · {memberById[notes.by]?.name.split(' ')[0]}</span>
          </div>
          {notes.summary ? <p className="mt-summary">{notes.summary}</p> : <p className="hint">No summary yet.</p>}
          {notes.discussion.length ? (
            <dl className="detail-list mt-discussion">
              {notes.discussion.map((d, i) => <Fragment key={i}><dt>{d.topic}</dt><dd>{d.detail || '—'}</dd></Fragment>)}
            </dl>
          ) : null}
          {notes.decisions.length ? (
            <>
              <h4 className="label-mono section-label">Decisions</h4>
              <ul className="mt-decisions">{notes.decisions.map((d, i) => <li key={i}><Icon name="circle-check" />{d}</li>)}</ul>
            </>
          ) : null}
          <h4 className="label-mono section-label">Action items · {notes.actions.filter(a => a.status !== 'done').length} open</h4>
          <ul className="mt-actions">
            {notes.actions.map(a => (
              <li key={a.id} className={a.status === 'done' ? 'is-done' : undefined}>
                <input
                  type="checkbox"
                  aria-label={`Mark “${a.text}” done`}
                  checked={a.status === 'done'}
                  onChange={() => updateActionItem(meeting.id, a.id, { status: a.status === 'done' ? 'open' : 'done' })}
                />
                <span className="mt-actions__text">
                  <span>{a.text}</span>
                  <span className={'mono-faint' + (a.status !== 'done' && a.due < TODAY ? ' is-overdue' : '')}>{describePerson(db, a.owner).name} · due {a.due ? formatShort(a.due) : '—'}</span>
                </span>
                {a.taskId ? (
                  <a className="link-chip" href={`#/meetings?id=${meeting.id}&task=${a.taskId}`}><Icon name="list-checks" /><span className="mono-faint">{a.taskId}</span></a>
                ) : a.status !== 'done' ? (
                  <button type="button" className="btn btn--ghost btn--sm" onClick={() => onCreateTask({ meeting, action: a })}>
                    <Icon name="plus" />
                    Task
                  </button>
                ) : null}
              </li>
            ))}
            {notes.actions.length === 0 ? <li className="hint">No action items.</li> : null}
          </ul>
          {notes.nextMeeting ? <p className="hint">Next meeting: {formatLong(notes.nextMeeting)}</p> : null}
        </div>
      ) : state === 'notes-due' ? (
        <p className="form__note mt-due"><Icon name="alarm-clock" />This meeting has taken place but has no notes yet.</p>
      ) : null}
    </article>
  )
}
