import { useState } from 'react'
import Icon from '../../components/ui/Icon.jsx'
import Modal from '../../components/ui/Modal.jsx'
import { PHASE_LABEL_MAX, SCHEDULE_PHASES, phaseNameErrors } from '../../data/schedule.js'
import { savePhaseNames } from '../../store/actions.js'

/**
 * Side panel where a PM names the schedule phases the project's way (e.g. TMAP's UR, DR, PU …). The
 * seven phases and their order stay; changes stay in the panel until Save, Cancel or Esc drops them.
 */
export default function PhaseNames({ open, onClose, project, labels }) {
  return (
    <Modal side open={open} onClose={onClose} eyebrow={`${project.code} · Master Schedule`} title="Phase names">
      {open ? <PhaseForm projectId={project.id} labels={labels} onDone={onClose} /> : null}
    </Modal>
  )
}

function PhaseForm({ projectId, labels, onDone }) {
  const [draft, setDraft] = useState(labels)
  const [errors, setErrors] = useState({})
  const [tried, setTried] = useState(false)

  const change = (phase, label) => {
    const next = { ...draft, [phase]: label }
    setDraft(next)
    if (tried) setErrors(phaseNameErrors(next))
  }

  const submit = event => {
    event.preventDefault()
    const found = phaseNameErrors(draft)
    setTried(true)
    setErrors(found)
    if (Object.keys(found).length) {
      requestAnimationFrame(() => event.target.querySelector('[aria-invalid="true"]')?.focus())
      return
    }
    if (savePhaseNames(projectId, draft)) onDone()
  }

  return (
    <form className="pn" onSubmit={submit} noValidate>
      <p className="hint">
        Call the phases what the project calls them, for example “UR · User Requirement” and “DR · Design
        Requirement” in a TMAP project. The phases and their order stay the same; reports and the Gantt
        show these names.
      </p>
      <ol className="pn__list">
        {SCHEDULE_PHASES.map(phase => (
          <li key={phase} className="pn__row">
            <label className={'field' + (errors[phase] ? ' field--invalid' : '')}>
              <span className="field__label">{phase}</span>
              <input
                className="input"
                value={draft[phase]}
                maxLength={PHASE_LABEL_MAX + 10}
                aria-invalid={errors[phase] ? true : undefined}
                aria-describedby={`pn-note-${phase}`}
                onChange={e => change(phase, e.target.value)}
              />
              <span id={`pn-note-${phase}`} className={errors[phase] ? 'field__error' : 'hint'}>
                {errors[phase] ?? (draft[phase].trim() === phase ? 'Standard name' : `Standard name: ${phase}`)}
              </span>
            </label>
          </li>
        ))}
      </ol>
      <div className="form__actions pn__actions">
        <button type="button" className="btn btn--ghost" onClick={() => { setDraft(Object.fromEntries(SCHEDULE_PHASES.map(p => [p, p]))); if (tried) setErrors({}) }}>
          <Icon name="rotate-ccw" />
          Use the standard names
        </button>
        <span className="pn__actions-end">
          <button type="button" className="btn btn--secondary" onClick={onDone}>Cancel</button>
          <button type="submit" className="btn btn--primary">Save names</button>
        </span>
      </div>
    </form>
  )
}
