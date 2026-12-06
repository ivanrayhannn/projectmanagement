import { useId, useState } from 'react'
import Icon from '../ui/Icon.jsx'
import Tag from '../ui/Tag.jsx'
import { LINK_TYPES, TASK_STATUSES } from '../../data/tasks.js'
import { useDb } from '../../store/db.js'
import { linkIssues, unlinkIssues } from '../../store/actions.js'
import { setHashParams } from '../../lib/useHashRoute.js'
import { canSee, useRole } from '../../lib/permissions.js'

const statusOf = task => TASK_STATUSES.find(s => s.id === task.status)

/**
 * Linked issues of an issue, grouped by relation (blockers first). Each row opens the other issue in
 * this panel. "Link issue" adds a relation; the other issue gets the inverse one. An issue the role may
 * not see shows its id only. `readOnly` hides adding and removing.
 */
export default function LinkedIssues({ task, readOnly = false }) {
  const db = useDb()
  const role = useRole().id
  const links = task.links ?? []
  const [adding, setAdding] = useState(false)
  const formId = useId()
  const openBlockers = links.filter(l => l.type === 'blockedBy').map(l => db.tasks.find(t => t.id === l.id)).filter(t => t && t.status !== 'done')
  const linked = new Set(links.map(l => l.id))
  const candidates = db.tasks.filter(t => t.id !== task.id && !linked.has(t.id) && canSee(t, role))

  return (
    <div className="lk">
      {openBlockers.length ? (
        <p className="lk__blocked">
          <Icon name="octagon-alert" />
          <span>
            Waiting on {openBlockers.length === 1 ? `${openBlockers[0].id}, which is not done yet` : `${openBlockers.length} issues that are not done yet`}.
          </span>
        </p>
      ) : null}

      {links.length ? (
        Object.entries(LINK_TYPES).map(([type, label]) => {
          const group = links.filter(l => l.type === type)
          if (!group.length) return null
          return (
            <div key={type} className="lk__group">
              <h4 className="label-mono lk__label">{label}</h4>
              <ul className="record-list">
                {group.map(link => {
                  const found = db.tasks.find(t => t.id === link.id)
                  const other = canSee(found, role) ? found : null
                  const status = other ? statusOf(other) : null
                  return (
                    <li key={link.id}>
                      {other ? (
                        <button type="button" className="td__issue" onClick={() => setHashParams({ task: link.id })}>
                          <span className="mono">{link.id}</span> {other.title}
                        </button>
                      ) : (
                        <span className="td__issue td__issue--closed">
                          <span className="mono">{link.id}</span> {found ? <span className="hint"><Icon name="lock" /> Not shared with your role</span> : <span className="hint">(no longer exists)</span>}
                        </span>
                      )}
                      <span className="lk__end">
                        {status ? <Tag tone={status.tone}>{status.label}</Tag> : null}
                        {readOnly ? null : <button type="button" className="att__icon-btn" aria-label={`Remove link: ${label.toLowerCase()} ${link.id}`} title="Remove link" onClick={() => unlinkIssues(task.id, link.id)}>
                          <Icon name="x" />
                        </button>}
                      </span>
                    </li>
                  )
                })}
              </ul>
            </div>
          )
        })
      ) : <p className="hint">No linked issues.</p>}

      {readOnly ? null : adding ? (
        <form
          id={formId}
          className="lk__form"
          aria-label="Link an issue"
          onSubmit={event => {
            event.preventDefault()
            const v = Object.fromEntries(new FormData(event.currentTarget))
            if (linkIssues(task.id, v.type, v.issue)) setAdding(false)
          }}
        >
          <label className="lk__field">
            <span className="label-mono">This issue</span>
            <select className="input" name="type" defaultValue="relates">
              {Object.entries(LINK_TYPES).map(([type, label]) => <option key={type} value={type}>{label.toLowerCase()}</option>)}
            </select>
          </label>
          <label className="lk__field lk__field--wide">
            <span className="label-mono">Issue</span>
            <select className="input" name="issue" required defaultValue="" autoFocus>
              <option value="" disabled>Choose an issue</option>
              {candidates.map(t => <option key={t.id} value={t.id}>{t.id} · {t.title}</option>)}
            </select>
          </label>
          <div className="action-row lk__actions">
            <button type="button" className="btn btn--secondary btn--sm" onClick={() => setAdding(false)}>Cancel</button>
            <button type="submit" className="btn btn--primary btn--sm">Link</button>
          </div>
        </form>
      ) : (
        <button type="button" className="btn btn--ghost btn--sm lk__add" onClick={() => setAdding(true)} disabled={!candidates.length}>
          <Icon name="link" />
          Link issue
        </button>
      )}
    </div>
  )
}
