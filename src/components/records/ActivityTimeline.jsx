import { useEffect, useId, useRef, useState } from 'react'
import Icon from '../ui/Icon.jsx'
import { memberById } from '../../data/lookup.js'
import { formatLong } from '../../lib/dates.js'
import { historyByDay } from '../../lib/taskHistory.js'
import { mockMode, mockSend } from '../../lib/mockApi.js'
import { useHashRoute } from '../../lib/useHashRoute.js'

const ICON = {
  status: 'arrow-right',
  field: 'pencil',
  description: 'file-text',
  criteria: 'list-checks',
  attachment: 'paperclip',
  link: 'link',
  comment: 'message-square',
  work: 'clock',
  refused: 'octagon-alert',
}

// What the "Show" filter offers: groups of entry kinds. Only groups the issue has are listed.
const GROUPS = [
  { id: 'status', label: 'Status', kinds: ['status', 'refused'] },
  { id: 'fields', label: 'Fields and description', kinds: ['field', 'description'] },
  { id: 'criteria', label: 'Acceptance criteria', kinds: ['criteria'] },
  { id: 'files', label: 'Files', kinds: ['attachment'] },
  { id: 'links', label: 'Linked issues', kinds: ['link'] },
  { id: 'comments', label: 'Comments', kinds: ['comment'] },
  { id: 'work', label: 'Work log', kinds: ['work'] },
]
const groupOf = kind => GROUPS.find(g => g.kinds.includes(kind))?.id

// Entries per page: the newest first, older ones a page at a time.
export const PAGE = 10

const changes = n => `${n} ${n === 1 ? 'change' : 'changes'}`
const nameOf = id => memberById[id]?.name ?? id

/**
 * History of an issue as a timeline: days newest first, each change with who did it and when. Filter
 * by kind of change and by person; the newest PAGE entries show first and older ones load on request
 * (through mockSend, so ?mock=slow|error show the loading and failed states).
 */
export default function ActivityTimeline({ task }) {
  const history = task.history ?? []
  const { params } = useHashRoute()
  const mode = mockMode(params)
  const [kind, setKind] = useState('all')
  const [person, setPerson] = useState('all')
  const [shown, setShown] = useState(PAGE)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState(null)
  const [focusIndex, setFocusIndex] = useState(null)
  const request = useRef(0)
  const list = useRef(null)
  const kindSelect = useRef(null)
  const statusId = useId()

  // After a page loads, focus its first entry, so keyboard and screen reader users continue there.
  useEffect(() => {
    if (focusIndex == null) return
    list.current?.querySelector(`[data-index="${focusIndex}"]`)?.focus()
    setFocusIndex(null)
  }, [focusIndex])

  if (!history.length) return <p className="hint">Changes to status, people, dates, criteria, files and links show here as they happen.</p>

  const count = (byKind, byPerson) => history.filter(h => (byKind === 'all' || groupOf(h.kind) === byKind) && (byPerson === 'all' || h.by === byPerson)).length
  // Every kind and person the issue has stays listed; the counts follow the other filter (0 included).
  const kinds = GROUPS.map(g => ({ ...g, n: count(g.id, person) })).filter(g => count(g.id, 'all'))
  const people = [...new Set(history.map(h => h.by))].map(id => ({ id, name: nameOf(id), n: count(kind, id) })).sort((a, b) => a.name.localeCompare(b.name))

  const matching = history.filter(h => (kind === 'all' || groupOf(h.kind) === kind) && (person === 'all' || h.by === person))
  const ordered = historyByDay(matching).flatMap(day => day.entries)
  const visible = ordered.slice(0, shown)
  // Group the visible entries by day, keeping their order (newest first).
  const days = []
  for (const entry of visible) {
    const date = entry.at.slice(0, 10)
    if (days[days.length - 1]?.date !== date) days.push({ date, entries: [] })
    days[days.length - 1].entries.push(entry)
  }
  const left = ordered.length - visible.length
  const filtered = kind !== 'all' || person !== 'all'

  // A new filter starts again from the newest entries; a page still loading is dropped.
  const refilter = apply => {
    request.current += 1
    apply()
    setShown(PAGE)
    setLoading(false)
    setError(null)
  }

  const loadOlder = () => {
    const ticket = ++request.current
    setLoading(true)
    setError(null)
    mockSend(`history:${task.id}:${kind}:${person}:${shown}`, mode).then(
      () => {
        if (ticket !== request.current) return
        setLoading(false)
        setFocusIndex(shown)
        setShown(s => s + PAGE)
      },
      failure => {
        if (ticket !== request.current) return
        setLoading(false)
        setError(failure.message)
      },
    )
  }

  let index = 0
  return (
    <div className="tl">
      <div className="tl__filters" role="group" aria-label="Filter history">
        <label className="tl__filter">
          <span className="label-mono">Show</span>
          <select ref={kindSelect} className="input" value={kind} onChange={e => refilter(() => setKind(e.target.value))}>
            <option value="all">All changes ({count('all', person)})</option>
            {kinds.map(g => <option key={g.id} value={g.id}>{g.label} ({g.n})</option>)}
          </select>
        </label>
        <label className="tl__filter">
          <span className="label-mono">By</span>
          <select className="input" value={person} onChange={e => refilter(() => setPerson(e.target.value))}>
            <option value="all">Anyone ({count(kind, 'all')})</option>
            {people.map(p => <option key={p.id} value={p.id}>{p.name} ({p.n})</option>)}
          </select>
        </label>
      </div>

      {ordered.length ? (
        <div className="tl__days" ref={list}>
          {days.map(day => (
            <section key={day.date} className="tl__day" aria-label={formatLong(day.date)}>
              <h4 className="label-mono tl__date">{formatLong(day.date)}</h4>
              <ol className="tl__list">
                {day.entries.map(entry => {
                  const at = index++
                  return (
                    <li key={at} className={'tl__item tl__item--' + entry.kind} data-index={at} tabIndex={-1}>
                      <span className="tl__dot" aria-hidden="true"><Icon name={ICON[entry.kind] ?? 'history'} /></span>
                      <div className="tl__body">
                        <p>{entry.text}</p>
                        <span className="mono-faint">
                          {nameOf(entry.by)}
                          {entry.at.length > 10 ? <> · <time dateTime={entry.at}>{entry.at.slice(11, 16)}</time></> : null}
                        </span>
                      </div>
                    </li>
                  )
                })}
              </ol>
            </section>
          ))}
        </div>
      ) : (
        <div className="tl__empty">
          <p className="hint">No changes match these filters.</p>
          <button type="button" className="btn btn--secondary btn--sm" onClick={() => {
            // The button goes away with the empty state: focus moves to the first filter.
            refilter(() => { setKind('all'); setPerson('all') })
            kindSelect.current?.focus()
          }}>
            <Icon name="x" />
            Clear filters
          </button>
        </div>
      )}

      {ordered.length ? (
        <div className="tl__foot">
          <p id={statusId} className="mono-faint tl__count" role="status">
            {left ? `Showing the newest ${visible.length} of ${changes(ordered.length)}` : `All ${changes(ordered.length)} shown`}
            {filtered ? ` (filtered from ${history.length})` : ''}
          </p>
          {left ? (
            <button
              type="button"
              className="btn btn--secondary btn--sm"
              aria-describedby={statusId}
              aria-disabled={loading || undefined}
              aria-busy={loading || undefined}
              onClick={() => !loading && loadOlder()}
            >
              <Icon name={loading ? 'hourglass' : 'history'} />
              {loading ? 'Loading…' : `Load ${Math.min(PAGE, left)} older`}
            </button>
          ) : null}
        </div>
      ) : null}

      {error ? (
        <div className="tl__error" role="alert">
          <Icon name="triangle-alert" />
          <p><strong>Older changes did not load.</strong> {error}</p>
          <button type="button" className="btn btn--secondary btn--sm" onClick={loadOlder}>
            <Icon name="rotate-ccw" />
            Try again
          </button>
        </div>
      ) : null}
    </div>
  )
}
