import { useId, useRef, useState } from 'react'
import Icon from '../ui/Icon.jsx'
import Segmented from '../ui/Segmented.jsx'
import { applyFormat, parseMarkdown } from '../../lib/markdown.js'
import { memberById } from '../../data/lookup.js'

function Inline({ tokens }) {
  return tokens.map((t, i) => {
    if (t.type === 'strong') return <strong key={i}>{t.text}</strong>
    if (t.type === 'em') return <em key={i}>{t.text}</em>
    if (t.type === 'code') return <code key={i}>{t.text}</code>
    if (t.type === 'link') return <a key={i} href={t.href} target="_blank" rel="noopener noreferrer">{t.text}</a>
    if (t.type === 'mention') {
      const member = memberById[t.id]
      return member ? <span key={i} className="mention" title={member.role}>@{member.name}</span> : t.text
    }
    return t.text
  })
}

/** A description written in the Markdown subset of lib/markdown.js, shown as formatted text. */
export function RichText({ source, className = '' }) {
  return (
    <div className={'rich-text ' + className}>
      {parseMarkdown(source).map((block, i) => {
        if (block.type === 'h') return <h4 key={i}><Inline tokens={block.text} /></h4>
        if (block.type === 'ul' || block.type === 'ol') {
          const List = block.type
          return <List key={i}>{block.items.map((item, j) => <li key={j}><Inline tokens={item} /></li>)}</List>
        }
        return (
          <p key={i}>
            {block.lines.map((line, j) => (
              <span key={j}>{j ? <br /> : null}<Inline tokens={line} /></span>
            ))}
          </p>
        )
      })}
    </div>
  )
}

const TOOLS = [
  { kind: 'bold', label: 'Bold', icon: 'bold', key: 'b' },
  { kind: 'italic', label: 'Italic', icon: 'italic', key: 'i' },
  { kind: 'code', label: 'Code', icon: 'code', key: 'e' },
  { kind: 'link', label: 'Link', icon: 'link', key: 'k' },
  { kind: 'ul', label: 'Bulleted list', icon: 'list' },
  { kind: 'ol', label: 'Numbered list', icon: 'list-ordered' },
]
const MODES = [
  { value: 'write', label: 'Write' },
  { value: 'preview', label: 'Preview' },
]
const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform)
const shortcut = key => (isMac ? `⌘${key.toUpperCase()}` : `Ctrl+${key.toUpperCase()}`)

/**
 * Description editor: a toolbar that writes the Markdown subset, Write / Preview, Save and Cancel.
 * Ctrl/⌘ + B, I, E, K format the selection; Ctrl/⌘ + Enter saves; Esc cancels when nothing changed
 * (with changes it stays open, so a stray Esc never throws text away).
 */
export function RichTextEditor({ label, initial = '', placeholder, maxLength = 5000, onSave, onCancel }) {
  const [value, setValue] = useState(initial)
  const [mode, setMode] = useState('write')
  const area = useRef(null)
  const hintId = useId()
  const changed = value.trim() !== initial.trim()

  const format = kind => {
    const el = area.current
    if (!el) return
    const next = applyFormat(value, el.selectionStart, el.selectionEnd, kind)
    if (next.value.length > maxLength) return
    setValue(next.value)
    requestAnimationFrame(() => {
      el.focus()
      el.setSelectionRange(next.start, next.end)
    })
  }

  const keyDown = event => {
    const mod = event.ctrlKey || event.metaKey
    if (mod && event.key === 'Enter') {
      event.preventDefault()
      if (changed) onSave(value.trim())
      return
    }
    const tool = mod && !event.shiftKey && !event.altKey ? TOOLS.find(t => t.key === event.key.toLowerCase()) : null
    if (tool) {
      event.preventDefault()
      format(tool.kind)
    } else if (event.key === 'Escape') {
      // Keep the panel open: Esc leaves the editor, never the issue.
      event.preventDefault()
      event.stopPropagation()
      if (!changed) onCancel()
    }
  }

  return (
    <div className="rte">
      <div className="rte__bar">
        <Segmented label={`${label} view`} options={MODES} value={mode} onChange={setMode} />
        {mode === 'write' ? (
          <div className="rte__tools" role="toolbar" aria-label="Formatting">
            {TOOLS.map(t => (
              <button
                key={t.kind}
                type="button"
                className="rte__tool"
                aria-label={t.key ? `${t.label} (${shortcut(t.key)})` : t.label}
                title={t.key ? `${t.label} (${shortcut(t.key)})` : t.label}
                onClick={() => format(t.kind)}
              >
                <Icon name={t.icon} />
              </button>
            ))}
          </div>
        ) : null}
      </div>

      {mode === 'write' ? (
        <textarea
          ref={area}
          className="input rte__area"
          aria-label={label}
          aria-describedby={hintId}
          value={value}
          maxLength={maxLength}
          rows={Math.min(16, Math.max(6, value.split('\n').length + 1))}
          placeholder={placeholder}
          onChange={e => setValue(e.target.value)}
          onKeyDown={keyDown}
          autoFocus
        />
      ) : (
        <div className="rte__preview" aria-label={`${label} preview`} role="region">
          {value.trim() ? <RichText source={value} /> : <p className="hint">Nothing to preview yet.</p>}
        </div>
      )}

      <div className="rte__foot">
        <span id={hintId} className="hint">
          **bold**, _italic_, `code`, [link](https://…), lines starting with - or 1. make lists.
          <span className="rte__count"> {value.length} / {maxLength}</span>
        </span>
        <div className="action-row">
          <button type="button" className="btn btn--secondary btn--sm" onClick={onCancel}>Cancel</button>
          <button type="button" className="btn btn--primary btn--sm" disabled={!changed} onClick={() => onSave(value.trim())}>Save description</button>
        </div>
      </div>
    </div>
  )
}
