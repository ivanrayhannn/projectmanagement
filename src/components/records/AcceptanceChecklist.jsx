import { useId, useState } from 'react'
import Icon from '../ui/Icon.jsx'
import ProgressBar from '../ui/ProgressBar.jsx'
import { acceptanceOf } from '../../data/tasks.js'
import { newAcceptanceId, setAcceptance } from '../../store/actions.js'

const MAX = 200

/**
 * Acceptance criteria of an issue as a checklist: tick a criterion once the work meets it, add new
 * ones, remove ones that no longer apply. The count of met criteria is announced as it changes.
 * `readOnly` shows the same list as plain marks, without the controls.
 */
export default function AcceptanceChecklist({ task, readOnly = false }) {
  const items = acceptanceOf(task)
  const met = items.filter(i => i.done).length
  const [draft, setDraft] = useState('')
  const [error, setError] = useState(null)
  const inputId = useId()
  const errorId = useId()

  const toggle = id => setAcceptance(task.id, items.map(i => (i.id === id ? { ...i, done: !i.done } : i)))
  const remove = item => setAcceptance(task.id, items.filter(i => i.id !== item.id), 'Criterion removed')
  const add = event => {
    event.preventDefault()
    const text = draft.trim().replace(/\s+/g, ' ')
    if (!text) return setError('Write the criterion first.')
    if (items.some(i => i.text.toLowerCase() === text.toLowerCase())) return setError('This criterion is already on the list.')
    setAcceptance(task.id, [...items, { id: newAcceptanceId(), text, done: false }], 'Criterion added')
    setDraft('')
    setError(null)
  }

  return (
    <div className="ac">
      {items.length ? (
        <>
          <div className="ac__progress">
            <span className="mono" aria-live="polite">{met} of {items.length} met</span>
            <ProgressBar value={(met / items.length) * 100} tone={met === items.length ? 'var(--color-positive)' : 'var(--color-accent)'} />
          </div>
          {task.status === 'done' && met < items.length ? (
            <p className="ac__warn">
              <Icon name="triangle-alert" />
              Marked Done with {items.length - met} {items.length - met === 1 ? 'criterion' : 'criteria'} not met.
            </p>
          ) : null}
          <ul className="ac__list">
            {items.map(item => (
              <li key={item.id} className={item.done ? 'is-met' : undefined}>
                {readOnly ? (
                  <span className="ac__item ac__item--static">
                    <Icon name={item.done ? 'circle-check' : 'circle'} />
                    <span className="sr-only">{item.done ? 'Met: ' : 'Not met: '}</span>
                    <span className="ac__text">{item.text}</span>
                  </span>
                ) : (
                  <>
                    <label className="ac__item">
                      <input type="checkbox" className="ac__check" checked={item.done} onChange={() => toggle(item.id)} />
                      <span className="ac__text">{item.text}</span>
                    </label>
                    <button type="button" className="ac__remove" aria-label={`Remove criterion: ${item.text}`} title="Remove" onClick={() => remove(item)}>
                      <Icon name="trash-2" />
                    </button>
                  </>
                )}
              </li>
            ))}
          </ul>
        </>
      ) : <p className="hint">{readOnly ? 'No acceptance criteria.' : 'No acceptance criteria yet. They say when the work counts as done.'}</p>}

      {readOnly ? null : <form className="ac__add" onSubmit={add} noValidate>
        <label htmlFor={inputId} className="sr-only">New acceptance criterion</label>
        <input
          id={inputId}
          className="input"
          value={draft}
          maxLength={MAX}
          placeholder="Add a criterion"
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? errorId : undefined}
          onChange={e => {
            setDraft(e.target.value)
            if (error) setError(null)
          }}
        />
        <button type="submit" className="btn btn--secondary btn--sm">
          <Icon name="plus" />
          Add
        </button>
      </form>}
      {error ? <span id={errorId} className="field__error" role="alert">{error}</span> : null}
    </div>
  )
}
