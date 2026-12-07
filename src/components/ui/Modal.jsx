import { useEffect, useId, useRef } from 'react'
import Icon from './Icon.jsx'

/**
 * Modal dialog on the native <dialog> element (focus trap, Esc to close, backdrop click closes).
 * side: slides in from the right as a detail panel. Content is only mounted while open,
 * so forms inside start fresh every time.
 */
export default function Modal({ open, onClose, title, eyebrow, side = false, wide = false, actions, children }) {
  const ref = useRef(null)
  const titleId = useId()

  useEffect(() => {
    const dialog = ref.current
    if (!dialog) return
    if (open && !dialog.open) {
      dialog.showModal()
      // Forms start in their first field; detail panels start on the panel itself.
      const field = side ? null : dialog.querySelector('.modal__body .input:not([type=hidden]):not([disabled])')
      ;(field ?? dialog.querySelector('.modal__inner'))?.focus()
    }
    if (!open && dialog.open) dialog.close()
  }, [open, side])

  return (
    <dialog
      ref={ref}
      className={'modal' + (side ? ' modal--side' : '') + (wide ? ' modal--wide' : '')}
      aria-labelledby={titleId}
      // A dialog inside this one (a warning over a form) closes on its own: React passes its close
      // and cancel events up the tree, so only this dialog's own events close this one.
      onClose={event => event.target === ref.current && open && onClose()}
      onCancel={event => {
        if (event.target !== ref.current) return
        event.preventDefault()
        onClose()
      }}
      onClick={event => {
        if (event.target === ref.current) onClose()
      }}
    >
      {open ? (
        <div className="modal__inner" tabIndex={-1}>
          <header className="modal__head">
            <div className="modal__titles">
              {eyebrow ? <span className="label-sm modal__eyebrow">{eyebrow}</span> : null}
              <h2 id={titleId} className="card-title">{title}</h2>
            </div>
            <div className="modal__head-actions">
              {actions}
              <button type="button" className="icon-btn" aria-label="Close" onClick={onClose}>
                <Icon name="x" />
              </button>
            </div>
          </header>
          <div className="modal__body">{children}</div>
        </div>
      ) : null}
    </dialog>
  )
}

/**
 * Modal with a form. onSubmit receives the form values (by input name); return false to keep it open.
 * Uses native validation (required, min, max) so the prototype needs no form library.
 */
export function FormModal({ open, onClose, title, eyebrow, submitLabel = 'Save', onSubmit, side, wide, children }) {
  function handleSubmit(event) {
    event.preventDefault()
    const form = event.currentTarget
    const values = Object.fromEntries(new FormData(form))
    if (onSubmit(values, form) !== false) onClose()
  }
  return (
    <Modal open={open} onClose={onClose} title={title} eyebrow={eyebrow} side={side} wide={wide}>
      <form className="form" onSubmit={handleSubmit}>
        {children}
        <div className="form__actions">
          <button type="button" className="btn btn--secondary" onClick={onClose}>Cancel</button>
          <button type="submit" className="btn btn--primary">{submitLabel}</button>
        </div>
      </form>
    </Modal>
  )
}

/**
 * Labelled form control. Put an <input className="input">, <select> or <textarea> inside.
 * error: a validation message shown under the control (the field turns red); it replaces the hint.
 */
export function Field({ label, hint, error, wide = false, children }) {
  return (
    <label className={'field' + (wide ? ' field--wide' : '') + (error ? ' field--invalid' : '')}>
      <span className="field__label">{label}</span>
      {children}
      {error ? <span className="field__error">{error}</span> : hint ? <span className="hint">{hint}</span> : null}
    </label>
  )
}
