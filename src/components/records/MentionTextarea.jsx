import { forwardRef, useEffect, useId, useImperativeHandle, useRef, useState } from 'react'
import Avatar from '../ui/Avatar.jsx'
import { TEAM } from '../../data/team.js'
import { mentionAt } from '../../lib/markdown.js'

const LIMIT = 6

// Members whose id, first name or full name starts with the query; then those that only contain it.
function matches(query) {
  if (!query) return TEAM.slice(0, LIMIT)
  const starts = m => m.id.startsWith(query) || m.name.toLowerCase().split(' ').some(w => w.startsWith(query))
  const first = TEAM.filter(starts)
  const rest = TEAM.filter(m => !starts(m) && (m.name.toLowerCase().includes(query) || m.role.toLowerCase().includes(query)))
  return [...first, ...rest].slice(0, LIMIT)
}

/**
 * Textarea that suggests team members after "@". ↑ ↓ pick, Enter or Tab insert "@id ", Esc closes the
 * list (and only the list). Without an open list, keys go to `onKeyDown` as usual.
 */
const MentionTextarea = forwardRef(function MentionTextarea({ value, onChange, onKeyDown, className = '', ...props }, ref) {
  const area = useRef(null)
  useImperativeHandle(ref, () => area.current)
  const [mention, setMention] = useState(null) // { query, start }
  const [active, setActive] = useState(0)
  const [dismissed, setDismissed] = useState(null) // the @ position the user closed with Esc
  const listId = useId()
  const options = mention ? matches(mention.query) : []
  const open = Boolean(mention) && options.length > 0 && dismissed !== mention.start
  // A box low in a scrolling panel: bring the list into view when it opens.
  const list = useRef(null)
  useEffect(() => {
    if (open) list.current?.scrollIntoView({ block: 'nearest' })
  }, [open])

  const track = (text, caret) => {
    const next = mentionAt(text, caret)
    setMention(next)
    if (!next || next.start !== mention?.start || next.query !== mention?.query) setActive(0)
    if (!next) setDismissed(null)
  }

  const insert = member => {
    const el = area.current
    const caret = el.selectionStart
    const text = value.slice(0, mention.start) + `@${member.id} ` + value.slice(caret)
    const at = mention.start + member.id.length + 2
    onChange(text)
    setMention(null)
    requestAnimationFrame(() => {
      el.focus()
      el.setSelectionRange(at, at)
    })
  }

  const keyDown = event => {
    if (open) {
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.preventDefault()
        const step = event.key === 'ArrowDown' ? 1 : -1
        setActive(i => (i + step + options.length) % options.length)
        return
      }
      if ((event.key === 'Enter' && !event.ctrlKey && !event.metaKey) || event.key === 'Tab') {
        event.preventDefault()
        insert(options[active])
        return
      }
      if (event.key === 'Escape') {
        event.preventDefault()
        event.stopPropagation()
        setDismissed(mention.start)
        return
      }
    }
    onKeyDown?.(event)
  }

  return (
    <div className="mention-field">
      <textarea
        {...props}
        ref={area}
        className={className}
        value={value}
        aria-autocomplete="list"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        aria-activedescendant={open ? `${listId}-${options[active].id}` : undefined}
        onChange={event => {
          onChange(event.target.value)
          track(event.target.value, event.target.selectionStart)
        }}
        onKeyDown={keyDown}
        onKeyUp={event => {
          if (event.key === 'ArrowLeft' || event.key === 'ArrowRight' || event.key === 'Home' || event.key === 'End') track(value, event.currentTarget.selectionStart)
        }}
        onClick={event => track(value, event.currentTarget.selectionStart)}
        onBlur={() => setMention(null)}
      />
      {open ? (
        <ul ref={list} className="mention-list" id={listId} role="listbox" aria-label="Mention a member">
          {options.map((member, i) => (
            <li
              key={member.id}
              id={`${listId}-${member.id}`}
              role="option"
              aria-selected={i === active}
              className={i === active ? 'is-active' : undefined}
              // mousedown, not click: the textarea keeps focus and the caret.
              onMouseDown={event => {
                event.preventDefault()
                insert(member)
              }}
              onMouseEnter={() => setActive(i)}
            >
              <Avatar name={member.name} size="sm" />
              <span className="mention-list__name">{member.name}</span>
              <span className="mention-list__role mono-faint">@{member.id} · {member.role}</span>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  )
})

export default MentionTextarea
