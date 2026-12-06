import { useState } from 'react'
import Icon from '../../components/ui/Icon.jsx'
import Modal, { Field } from '../../components/ui/Modal.jsx'
import { COMPLEXITIES, FUNCTION_STATUS, FUNCTION_TYPES } from '../../data/functions.js'
import { TEAM } from '../../data/team.js'
import { validateBulkEdit } from '../../lib/functionRules.js'
import { useDb } from '../../store/db.js'
import { bulkUpdateFunctions } from '../../store/actions.js'

const KEEP = 'Keep current'
const EMPTY = { pic: '', type: '', complexity: '', status: '', progress: '' }

function Form({ ids, parentIds, onDone }) {
  const db = useDb()
  const [values, setValues] = useState(EMPTY)
  const [tried, setTried] = useState(false)
  const targets = db.functions.filter(f => ids.includes(f.id))
  const parents = targets.filter(f => parentIds.has(f.id)).length
  const leaves = targets.length - parents
  const result = validateBulkEdit(values, { targets, functions: db.functions, parentIds })
  const touched = Object.values(values).some(Boolean)
  const set = key => event => setValues(v => ({ ...v, [key]: event.target.value }))

  function submit(event) {
    event.preventDefault()
    setTried(true)
    if (result.errors || !result.changed) return
    bulkUpdateFunctions(result.rows.filter(r => r.changed).map(r => ({ id: r.fn.id, patch: r.patch })))
    onDone(true)
  }

  const failing = result.rows.filter(r => r.errors.length)
  return (
    <form className="form fd-form be-form" onSubmit={submit} noValidate>
      <p className="form__note hint">
        Fields left on “{KEEP}” stay as they are on each function. The same rules as a single edit apply to every row.
      </p>
      <Field label="PIC">
        <select className="input" name="pic" value={values.pic} onChange={set('pic')}>
          <option value="">{KEEP}</option>
          {TEAM.map(m => <option key={m.id} value={m.id}>{m.name} · {m.role}</option>)}
        </select>
      </Field>
      <Field label="Type">
        <select className="input" name="type" value={values.type} onChange={set('type')}>
          <option value="">{KEEP}</option>
          {FUNCTION_TYPES.map(t => <option key={t}>{t}</option>)}
        </select>
      </Field>
      <Field label="Complexity">
        <select className="input" name="complexity" value={values.complexity} onChange={set('complexity')}>
          <option value="">{KEEP}</option>
          {COMPLEXITIES.map(c => <option key={c}>{c}</option>)}
        </select>
      </Field>
      <Field label="Status" hint={leaves ? 'Done sets 100%, Not started sets 0% unless you enter a progress' : 'Only for rows without sub-functions'}>
        <select className="input" name="status" value={values.status} onChange={set('status')} disabled={!leaves}>
          <option value="">{KEEP}</option>
          {Object.entries(FUNCTION_STATUS).map(([value, meta]) => <option key={value} value={value}>{meta.label}</option>)}
        </select>
      </Field>
      <Field label="Progress (%)" hint="Whole number 0–100">
        <input
          className="input"
          name="progress"
          type="number"
          inputMode="numeric"
          step="1"
          min="0"
          max="100"
          placeholder={KEEP}
          value={values.progress}
          onChange={set('progress')}
          disabled={!leaves}
        />
      </Field>

      {parents ? (
        <p className="form__note hint be-note">
          <Icon name="info" />
          <span>{parents} of the selected {parents === 1 ? 'has' : 'have'} sub-functions: {parents === 1 ? 'its' : 'their'} status and progress stay rolled up.</span>
        </p>
      ) : null}

      {tried && failing.length ? (
        <div className="form__note be-errors" role="alert">
          <p className="field__error">
            {failing.length === 1 ? '1 function can’t' : `${failing.length} functions can’t`} take these values. Nothing was saved yet.
          </p>
          <ul>
            {failing.map(r => (
              <li key={r.fn.id}>
                <span className="mono">{r.fn.code}</span> {r.fn.name}: {r.errors.join(' ')}
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      <p className="form__note be-preview" aria-live="polite">
        {!touched ? 'Choose at least one value to change.'
          : result.errors ? `${result.errors} of ${targets.length} functions can’t take these values${result.changed ? `; the other ${result.changed} could be updated` : ''}. Change the values, or the selection, to save.`
          : result.changed ? `Will update ${result.changed} of ${targets.length} functions${result.skipped ? ` · ${result.skipped} already match` : ''}.`
            : 'The selected functions already have these values.'}
      </p>

      <div className="form__actions">
        <button type="button" className="btn btn--secondary" onClick={() => onDone(false)}>Cancel</button>
        <button type="submit" className="btn btn--primary" disabled={!touched || (!result.changed && !result.errors)}>
          {result.changed ? `Update ${result.changed} ${result.changed === 1 ? 'function' : 'functions'}` : 'Update functions'}
        </button>
      </div>
    </form>
  )
}

/** Edit PIC, type, complexity, status and progress of the selected functions at once. */
export default function BulkEdit({ open, ids, parentIds, project, onClose, onSaved }) {
  return (
    <Modal open={open} onClose={onClose} eyebrow={`${project.code} · Function List`} title={`Edit ${ids.length} ${ids.length === 1 ? 'function' : 'functions'}`}>
      <Form
        ids={ids}
        parentIds={parentIds}
        onDone={saved => {
          if (saved) onSaved()
          else onClose()
        }}
      />
    </Modal>
  )
}
