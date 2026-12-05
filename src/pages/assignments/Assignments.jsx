import { useState } from 'react'
import Icon from '../../components/ui/Icon.jsx'
import NewTaskModal from '../../components/records/NewTaskModal.jsx'
import PageHeader from '../../components/ui/PageHeader.jsx'
import Avatar from '../../components/ui/Avatar.jsx'
import ProgressBar from '../../components/ui/ProgressBar.jsx'
import Segmented from '../../components/ui/Segmented.jsx'
import TaskCard from '../../components/ui/TaskCard.jsx'
import { usageTone } from '../../components/ui/UsageMeter.jsx'
import { TEAM, CURRENT_MEMBER_ID } from '../../data/team.js'
import { TASK_STATUSES } from '../../data/tasks.js'
import { useDb } from '../../store/db.js'
import { setHashParams, useHashRoute } from '../../lib/useHashRoute.js'
import './assignments.css'

function memberLoad(db, member) {
  const open = db.tasks.filter(t => t.assignee === member.id && t.status !== 'done')
  const planned = open.reduce((sum, t) => sum + t.estimate, 0)
  const logged = db.worklogs.filter(w => w.member === member.id).reduce((sum, w) => sum + w.hours, 0)
  return { open: open.length, planned, logged, pct: Math.round((planned / member.capacity) * 100) }
}

/** Route "/assignments": team workload and per-person task list ("My tasks" for the signed-in user). */
export default function Assignments() {
  const db = useDb()
  const { params } = useHashRoute()
  const selectedId = TEAM.some(m => m.id === params.get('member')) ? params.get('member') : CURRENT_MEMBER_ID
  const setSelectedId = id => setHashParams({ member: id === CURRENT_MEMBER_ID ? null : id })
  const [showDone, setShowDone] = useState('open')
  const [creating, setCreating] = useState(false)
  const selected = TEAM.find(m => m.id === selectedId)
  const isMe = selected.id === CURRENT_MEMBER_ID
  const tasks = db.tasks.filter(t => t.assignee === selected.id && (showDone === 'all' || t.status !== 'done'))

  return (
    <main className="page">
      <div className="layout-stack">
        <PageHeader
          eyebrow="Delivery · Assignment"
          eyebrowIcon="users-round"
          title="Assignment & My Tasks"
          summary="Who is working on what this week. Planned hours come from open task estimates; logged hours from Work History. Click a task to reassign it or change its status."
        />

        <section aria-label="Team workload" className="as-team">
          {TEAM.map(member => {
            const load = memberLoad(db, member)
            return (
              <button
                key={member.id}
                type="button"
                className="as-member"
                aria-pressed={member.id === selectedId}
                onClick={() => setSelectedId(member.id)}
              >
                <span className="as-member__id">
                  <Avatar name={member.name} />
                  <span className="as-member__text">
                    <strong>{member.name}{member.id === CURRENT_MEMBER_ID ? ' (you)' : ''}</strong>
                    <span className="hint">{member.role} · {member.group}</span>
                  </span>
                </span>
                <span className="as-member__load">
                  <span className="as-member__nums">
                    <span>{load.planned} / {member.capacity} h planned</span>
                    <span style={{ color: usageTone(load.pct) }}>{load.pct}%</span>
                  </span>
                  <ProgressBar value={load.pct} tone={usageTone(load.pct)} />
                </span>
                <span className="mono-faint">{load.open} open tasks · {load.logged} h logged this week</span>
              </button>
            )
          })}
        </section>

        <section className="card as-tasks" aria-labelledby="as-tasks-title">
          <div className="panel-head">
            <div className="panel-head__text">
              <h2 id="as-tasks-title" className="card-title">{isMe ? 'My tasks' : `${selected.name.split(' ')[0]}'s tasks`}</h2>
              <span className="hint">{selected.group} · grouped by status</span>
            </div>
            <div className="wrap-row">
              <Segmented
                label="Task filter"
                options={[{ value: 'open', label: 'Open work' }, { value: 'all', label: 'Include done' }]}
                value={showDone}
                onChange={setShowDone}
              />
              <button type="button" className="btn btn--primary btn--sm" onClick={() => setCreating(true)}>
                <Icon name="plus" />
                Assign task
              </button>
            </div>
          </div>
          <div className="as-groups">
            {TASK_STATUSES.filter(s => showDone === 'all' || s.id !== 'done').map(status => {
              const items = tasks.filter(t => t.status === status.id)
              return (
                <div key={status.id} className={'as-group tone-' + status.tone}>
                  <h3 className="as-group__title label-mono">{status.label} · {items.length}</h3>
                  {items.map(task => <TaskCard key={task.id} task={task} showAssignee={false} />)}
                  {items.length === 0 ? <p className="hint">None</p> : null}
                </div>
              )
            })}
          </div>
        </section>
      </div>
      <NewTaskModal open={creating} onClose={() => setCreating(false)} initial={{ assignee: selected.id }} />
    </main>
  )
}
