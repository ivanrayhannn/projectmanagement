import { useId, useRef, useState } from 'react'
import Avatar from '../ui/Avatar.jsx'
import Icon from '../ui/Icon.jsx'
import { RichText } from './RichText.jsx'
import { memberById } from '../../data/lookup.js'
import { CURRENT_MEMBER_ID } from '../../data/team.js'
import { addComment } from '../../store/actions.js'
import { formatShort } from '../../lib/dates.js'

const MAX = 2000
const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform)

// "26 Nov" or "26 Nov, 14:05" when the comment carries a time.
const when = at => (at.length > 10 ? `${formatShort(at.slice(0, 10))}, ${at.slice(11, 16)}` : formatShort(at))

/**
 * Comments of an issue, oldest first, and the box to add one as the signed-in member. The text takes
 * the description's formatting (**bold**, _italic_, lists, links). Ctrl/⌘ + Enter posts; Esc with
 * text typed stays in the box instead of closing the panel.
 */
export default function Comments({ task }) {
  const comments = task.comments ?? []
  const [draft, setDraft] = useState('')
  const list = useRef(null)
  const hintId = useId()
  const me = memberById[CURRENT_MEMBER_ID]
  const text = draft.trim()

  const post = () => {
    if (!text) return
    addComment(task.id, text)
    setDraft('')
    requestAnimationFrame(() => list.current?.lastElementChild?.scrollIntoView({ block: 'nearest' }))
  }

  return (
    <div className="cm">
      {comments.length ? (
        <ol className="cm__list" ref={list} aria-label={`${comments.length} ${comments.length === 1 ? 'comment' : 'comments'}`}>
          {comments.map(c => {
            const author = memberById[c.by]
            return (
              <li key={c.id} className="cm__item">
                <Avatar name={author?.name ?? c.by} size="sm" />
                <div className="cm__body">
                  <div className="cm__meta">
                    <strong>{author?.name ?? c.by}</strong>
                    <time className="mono-faint" dateTime={c.at}>{when(c.at)}</time>
                  </div>
                  <RichText source={c.text} />
                </div>
              </li>
            )
          })}
        </ol>
      ) : <p className="hint">No comments yet. Ask a question or note a decision here so it stays with the issue.</p>}

      <form
        className="cm__compose"
        onSubmit={event => {
          event.preventDefault()
          post()
        }}
      >
        <Avatar name={me.name} size="sm" />
        <div className="cm__field">
          <textarea
            className="input cm__input"
            aria-label={`Comment on ${task.id}`}
            aria-describedby={hintId}
            rows={Math.min(8, Math.max(2, draft.split('\n').length))}
            maxLength={MAX}
            placeholder="Write a comment"
            value={draft}
            onChange={e => setDraft(e.target.value)}
            onKeyDown={event => {
              if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') {
                event.preventDefault()
                post()
              } else if (event.key === 'Escape' && draft) {
                event.preventDefault()
                event.stopPropagation()
              }
            }}
          />
          <div className="cm__actions">
            <span id={hintId} className="hint">
              {isMac ? '⌘' : 'Ctrl'}+Enter posts.
              {draft.length > MAX * 0.8 ? <span className="mono"> {draft.length} / {MAX}</span> : null}
            </span>
            <button type="submit" className="btn btn--primary btn--sm" disabled={!text}>
              <Icon name="message-square" />
              Comment
            </button>
          </div>
        </div>
      </form>
    </div>
  )
}
