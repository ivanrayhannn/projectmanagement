// Minutes of meeting as a Word-compatible document (.doc, HTML inside), built in the browser.
import { describePerson, meetingPeople } from '../../data/people.js'
import { describeTarget, memberById } from '../../data/lookup.js'
import { formatLong } from '../../lib/dates.js'
import { downloadText } from '../../lib/exportCsv.js'
import { escapeXml as esc } from '../../lib/escapeXml.js'

export function downloadMom(db, meeting) {
  const notes = meeting.notes
  const people = meetingPeople(meeting).map(k => describePerson(db, k))
  const target = describeTarget(meeting.target)
  const departments = meeting.departmentIds.map(id => db.departments.find(d => d.id === id)).filter(Boolean)
  const row = (label, value) => `<tr><th>${esc(label)}</th><td>${esc(value)}</td></tr>`
  const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${esc(meeting.title)}</title>
<style>
body { font-family: Arial, sans-serif; font-size: 10.5pt; color: #262626; }
h1 { font-size: 16pt; color: #1F3864; margin: 0 0 4pt; }
h2 { font-size: 11.5pt; color: #1F3864; border-bottom: 1px solid #1F3864; padding-bottom: 2pt; margin-top: 16pt; }
table { border-collapse: collapse; width: 100%; }
th, td { border: 1px solid #BFBFBF; padding: 4pt 6pt; text-align: left; vertical-align: top; }
th { background: #F2F2F2; width: 28%; }
thead th { background: #1F3864; color: #FFFFFF; width: auto; }
.muted { color: #595959; font-size: 9pt; }
</style></head><body>
<h1>Minutes of Meeting — ${esc(meeting.title)}</h1>
<p class="muted">${esc(meeting.id)} · ${notes.status === 'final' ? 'Final' : 'Draft'} · updated ${esc(formatLong(notes.updated))} by ${esc(memberById[notes.by]?.name ?? '')}</p>
<table>
${row('Date & time', `${formatLong(meeting.date)}, ${meeting.start}–${meeting.end}`)}
${row('Type', meeting.type)}
${row('Location', `${meeting.mode} · ${meeting.location}`)}
${row('Related to', target ? `${target.code} ${target.label}` : '—')}
${row('Change request', meeting.crId ?? '—')}
${row('Departments', departments.map(d => `${d.name} (${d.organisation})`).join(', '))}
${row('Organizer', memberById[meeting.organizer]?.name ?? '')}
</table>
<h2>Attendance</h2>
<table><thead><tr><th>Name</th><th>Position · department</th><th>Attendance</th></tr></thead><tbody>
${people.map(p => `<tr><td>${esc(p.name)}</td><td>${esc(p.detail)}</td><td>${notes.attendance[p.key] === 'absent' ? 'Absent' : 'Present'}</td></tr>`).join('')}
</tbody></table>
<h2>Agenda</h2>
<ol>${meeting.agenda.split('\n').filter(Boolean).map(a => `<li>${esc(a)}</li>`).join('')}</ol>
<h2>Summary</h2>
<p>${esc(notes.summary || '—')}</p>
<h2>Discussion</h2>
<table><thead><tr><th>Topic</th><th>Notes</th></tr></thead><tbody>
${notes.discussion.map(d => `<tr><td>${esc(d.topic)}</td><td>${esc(d.detail)}</td></tr>`).join('') || '<tr><td colspan="2">—</td></tr>'}
</tbody></table>
<h2>Decisions</h2>
${notes.decisions.length ? `<ol>${notes.decisions.map(d => `<li>${esc(d)}</li>`).join('')}</ol>` : '<p>—</p>'}
<h2>Action items</h2>
<table><thead><tr><th>#</th><th>Action</th><th>Owner</th><th>Due</th><th>Status</th></tr></thead><tbody>
${notes.actions.map(a => `<tr><td>${esc(a.id)}</td><td>${esc(a.text)}</td><td>${esc(describePerson(db, a.owner).name)}</td><td>${esc(a.due ? formatLong(a.due) : '')}</td><td>${a.status === 'done' ? 'Done' : 'Open'}${a.taskId ? ` (${esc(a.taskId)})` : ''}</td></tr>`).join('') || '<tr><td colspan="5">—</td></tr>'}
</tbody></table>
${notes.nextMeeting ? `<h2>Next meeting</h2><p>${esc(formatLong(notes.nextMeeting))}</p>` : ''}
</body></html>`
  downloadText(`MoM-${meeting.id}.doc`, html, 'application/msword')
}
