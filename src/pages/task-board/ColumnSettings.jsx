import { useState } from 'react'
import Icon from '../../components/ui/Icon.jsx'
import Modal from '../../components/ui/Modal.jsx'
import { BOARD_COLUMNS, COLUMN_LABEL_MAX, WIP_MAX, boardColumns, columnErrors } from '../../data/kanban.js'
import { saveBoardColumns } from '../../store/actions.js'

const draftOf = columns => columns.map(c => ({ status: c.status, label: c.label, wip: c.wip == null ? '' : String(c.wip), hidden: c.hidden }))

/**
 * Side panel to manage the board's columns: name, order, shown or hidden, and WIP limit. Changes stay
 * in the panel until Save; Cancel or Esc drops them. `counts` gives the cards each status holds now.
 */
export default function ColumnSettings({ open, onClose, saved, counts }) {
  return (
    <Modal side open={open} onClose={onClose} eyebrow="Kanban Board" title="Columns & WIP limits">
      {open ? <ColumnForm saved={saved} counts={counts} onDone={onClose} /> : null}
    </Modal>
  )
}

function ColumnForm({ saved, counts, onDone }) {
  const [draft, setDraft] = useState(() => draftOf(boardColumns(saved)))
  const [errors, setErrors] = useState({})
  const [tried, setTried] = useState(false)

  const change = (status, patch) => {
    const next = draft.map(c => (c.status === status ? { ...c, ...patch } : c))
    setDraft(next)
    if (tried) setErrors(columnErrors(next))
  }

  // Move a column one place; focus stays on the button pressed (the row moves in the DOM).
  const move = (status, by) => {
    const from = draft.findIndex(c => c.status === status)
    const to = from + by
    if (to < 0 || to >= draft.length) return
    const next = [...draft]
    next.splice(to, 0, next.splice(from, 1)[0])
    setDraft(next)
    const id = `cs-${by < 0 ? 'up' : 'down'}-${status}`
    requestAnimationFrame(() => document.getElementById(id)?.focus())
  }

  const submit = event => {
    event.preventDefault()
    const found = columnErrors(draft)
    setTried(true)
    setErrors(found)
    if (Object.keys(found).length) {
      requestAnimationFrame(() => event.target.querySelector('[aria-invalid="true"]')?.focus())
      return
    }
    if (saveBoardColumns(draft)) onDone()
  }

  return (
    <form className="cs" onSubmit={submit} noValidate>
      <p className="hint">
        Each column shows one task status. Rename, reorder or hide columns, and set a WIP limit: the most
        cards a column should hold before the team finishes work instead of starting more.
      </p>
      <ol className="cs__list">
        {draft.map((c, i) => {
          const error = errors[c.status] ?? {}
          const count = counts[c.status] ?? 0
          const wip = Number(c.wip)
          const over = c.wip !== '' && !error.wip && count > wip
          const name = c.label.trim() || 'this column'
          return (
            <li key={c.status} className={'cs__row' + (c.hidden ? ' is-hidden' : '')}>
              <div className="cs__head">
                <span className="label-mono cs__status">Status: {BOARD_COLUMNS.find(b => b.status === c.status)?.label ?? c.status}</span>
                <span className="cs__order">
                  <button type="button" id={`cs-up-${c.status}`} className="icon-btn" aria-label={`Move ${name} up`} aria-disabled={i === 0 || undefined} onClick={() => move(c.status, -1)}>
                    <Icon name="arrow-up" />
                  </button>
                  <button type="button" id={`cs-down-${c.status}`} className="icon-btn" aria-label={`Move ${name} down`} aria-disabled={i === draft.length - 1 || undefined} onClick={() => move(c.status, 1)}>
                    <Icon name="arrow-down" />
                  </button>
                </span>
              </div>
              <div className="cs__fields">
                <label className={'field' + (error.label ? ' field--invalid' : '')}>
                  <span className="field__label">Name</span>
                  <input
                    className="input"
                    value={c.label}
                    maxLength={COLUMN_LABEL_MAX + 10}
                    aria-invalid={error.label ? true : undefined}
                    aria-describedby={error.label ? `cs-label-err-${c.status}` : undefined}
                    onChange={e => change(c.status, { label: e.target.value })}
                  />
                  {error.label ? <span id={`cs-label-err-${c.status}`} className="field__error">{error.label}</span> : null}
                </label>
                <label className={'field cs__wip' + (error.wip ? ' field--invalid' : '')}>
                  <span className="field__label">WIP limit</span>
                  <input
                    className="input"
                    type="number"
                    inputMode="numeric"
                    min="1"
                    max={WIP_MAX}
                    step="1"
                    placeholder="No limit"
                    value={c.wip}
                    aria-invalid={error.wip ? true : undefined}
                    aria-describedby={`cs-wip-note-${c.status}`}
                    onChange={e => change(c.status, { wip: e.target.value })}
                  />
                  <span id={`cs-wip-note-${c.status}`} className={error.wip ? 'field__error' : over ? 'cs__over' : 'hint'}>
                    {error.wip ?? (over ? `${count} cards now: ${count - wip} over this limit.` : `${count} ${count === 1 ? 'card' : 'cards'} now.`)}
                  </span>
                </label>
              </div>
              <label className="cs__show">
                <input type="checkbox" checked={!c.hidden} onChange={e => change(c.status, { hidden: !e.target.checked })} />
                <span>Show on the board</span>
              </label>
            </li>
          )
        })}
      </ol>
      {errors.form ? <p className="field__error" role="alert">{errors.form}</p> : null}
      <div className="form__actions cs__actions">
        <button type="button" className="btn btn--ghost" onClick={() => { setDraft(draftOf(boardColumns(BOARD_COLUMNS))); if (tried) setErrors({}) }}>
          <Icon name="rotate-ccw" />
          Use the defaults
        </button>
        <span className="cs__actions-end">
          <button type="button" className="btn btn--secondary" onClick={onDone}>Cancel</button>
          <button type="submit" className="btn btn--primary">Save columns</button>
        </span>
      </div>
    </form>
  )
}
