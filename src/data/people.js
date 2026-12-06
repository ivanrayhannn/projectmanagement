// People in meetings: stakeholders (master data) and DX team members, referenced by key
// "sh:<stakeholder id>" or "tm:<team member id>".
import { TEAM } from './team.js'

export const stakeholderKey = id => 'sh:' + id
export const memberKey = id => 'tm:' + id

/** { key, name, detail, group } for a person key, or a placeholder when the record is gone. */
export function describePerson(db, key) {
  const [kind, ...rest] = String(key ?? '').split(':')
  const id = rest.join(':')
  if (kind === 'tm') {
    const m = TEAM.find(t => t.id === id)
    return m ? { key, name: m.name, detail: `${m.role} · DX Team`, group: 'DX Team' } : { key, name: 'Unknown member', detail: '', group: 'DX Team' }
  }
  const s = db.stakeholders.find(x => x.id === id)
  if (!s) return { key, name: 'Removed stakeholder', detail: '', group: '—' }
  const d = db.departments.find(x => x.id === s.departmentId)
  return { key, name: s.name, detail: `${s.position} · ${d ? d.name : '—'}`, group: d ? `${d.name} — ${d.organisation}` : '—', departmentId: s.departmentId }
}

/** Everyone invited to a meeting, as person keys. */
export function meetingPeople(meeting) {
  return [...meeting.stakeholderIds.map(stakeholderKey), ...meeting.teamIds.map(memberKey)]
}
