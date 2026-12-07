import { useId, useRef } from 'react'
import Icon from './Icon.jsx'

/**
 * "Move to…" menu on a board card (or a backlog row, with its own icon, label and heading): the way to change a card's column without dragging (touch,
 * keyboard, switch access; WCAG 2.5.7). `targets` are the other columns: [{ status, label, note }].
 * The list opens in the top layer (Popover API), so the board's scroll box cannot clip it; it closes
 * on Esc or a click outside. Arrow keys move between the choices.
 */
export default function MoveMenu({ task, targets, onMove, icon = 'arrow-right', label, heading = 'Move to', className = 'task-card__move', onButtonKeyDown, keyShortcuts }) {
  const button = useRef(null)
  const list = useRef(null)
  const id = useId()

  const place = () => {
    const box = button.current.getBoundingClientRect()
    const menu = list.current
    const width = menu.offsetWidth
    const height = menu.offsetHeight
    const left = Math.max(8, Math.min(box.right - width, window.innerWidth - width - 8))
    const below = box.bottom + 4
    menu.style.left = `${left}px`
    menu.style.top = `${below + height > window.innerHeight - 8 ? Math.max(8, box.top - height - 4) : below}px`
  }

  const open = () => {
    list.current.showPopover()
    place()
    list.current.querySelector('[role="menuitem"]')?.focus()
  }

  const close = () => {
    list.current.hidePopover()
    button.current.focus()
  }

  const onKeyDown = event => {
    const items = [...list.current.querySelectorAll('[role="menuitem"]')]
    const at = items.indexOf(document.activeElement)
    const go = i => items[(i + items.length) % items.length]?.focus()
    if (event.key === 'ArrowDown') go(at + 1)
    else if (event.key === 'ArrowUp') go(at - 1)
    else if (event.key === 'Home') go(0)
    else if (event.key === 'End') go(items.length - 1)
    else if (event.key === 'Escape') close()
    else if (event.key === 'Tab') list.current.hidePopover()
    else return
    event.preventDefault()
  }

  return (
    <>
      <button
        ref={button}
        type="button"
        className={'icon-btn ' + className}
        aria-haspopup="menu"
        aria-controls={id}
        aria-label={label ?? `Move ${task.id} to another column`}
        title={`${heading}…`}
        onClick={open}
        onKeyDown={onButtonKeyDown}
        aria-keyshortcuts={keyShortcuts}
      >
        <Icon name={icon} />
      </button>
      <div ref={list} id={id} popover="auto" className="move-menu" role="menu" aria-label={`${heading}: ${task.id}`} onKeyDown={onKeyDown}>
        <p className="label-sm move-menu__title" aria-hidden="true">{heading}</p>
        {targets.map(t => (
          <button
            key={t.status}
            type="button"
            role="menuitem"
            className="move-menu__item"
            onClick={() => {
              list.current.hidePopover()
              onMove(t.status)
            }}
          >
            <span>{t.label}</span>
            {t.note ? <span className="move-menu__note">{t.note}</span> : null}
          </button>
        ))}
      </div>
    </>
  )
}
