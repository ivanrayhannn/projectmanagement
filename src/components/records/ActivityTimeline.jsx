import { useState } from 'react'
import Icon from '../ui/Icon.jsx'
import { memberById } from '../../data/lookup.js'
import { formatLong } from '../../lib/dates.js'
import { historyByDay } from '../../lib/taskHistory.js'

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
const FIRST = 12

/** History of an issue as a timeline: days newest first, each change with who did it and when. */
export default function ActivityTimeline({ task }) {
  const [all, setAll] = useState(false)
  const history = task.history ?? []
  if (!history.length) return <p className="hint">Changes to status, people, dates, criteria, files and links show here as they happen.</p>

  // Show the newest entries first; older ones on request.
  let left = all ? Infinity : FIRST
  const days = historyByDay(history)
    .map(day => {
      const entries = day.entries.slice(0, Math.max(0, left))
      left -= entries.length
      return { ...day, entries }
    })
    .filter(day => day.entries.length)

  return (
    <div className="tl">
      {days.map(day => (
        <section key={day.date} className="tl__day" aria-label={formatLong(day.date)}>
          <h4 className="label-mono tl__date">{formatLong(day.date)}</h4>
          <ol className="tl__list">
            {day.entries.map(entry => (
              <li key={entry.i} className={'tl__item tl__item--' + entry.kind}>
                <span className="tl__dot" aria-hidden="true"><Icon name={ICON[entry.kind] ?? 'history'} /></span>
                <div className="tl__body">
                  <p>{entry.text}</p>
                  <span className="mono-faint">
                    {memberById[entry.by]?.name ?? entry.by}
                    {entry.at.length > 10 ? <> · <time dateTime={entry.at}>{entry.at.slice(11, 16)}</time></> : null}
                  </span>
                </div>
              </li>
            ))}
          </ol>
        </section>
      ))}
      {history.length > FIRST ? (
        <button type="button" className="btn btn--ghost btn--sm tl__more" onClick={() => setAll(v => !v)} aria-expanded={all}>
          <Icon name={all ? 'arrow-up' : 'history'} />
          {all ? 'Show the latest only' : `Show all ${history.length} changes`}
        </button>
      ) : null}
    </div>
  )
}
