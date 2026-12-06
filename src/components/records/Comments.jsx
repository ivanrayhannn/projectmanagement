import { useEffect, useId, useRef, useState } from 'react'
import Avatar from '../ui/Avatar.jsx'
import Icon from '../ui/Icon.jsx'
import { RichText } from './RichText.jsx'
import MentionTextarea from './MentionTextarea.jsx'
import { memberById } from '../../data/lookup.js'
import { CURRENT_MEMBER_ID } from '../../data/team.js'
import { addComment } from '../../store/actions.js'
import { formatShort } from '../../lib/dates.js'
import { mentionedIds } from '../../lib/markdown.js'
import { mockMode, mockSend } from '../../lib/mockApi.js'
import { useHashRoute } from '../../lib/useHashRoute.js'

const MAX = 2000
const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform)

// "26 Nov" or "26 Nov, 14:05" when the comment carries a time.
// An unsent comment stays in the browser tab, per issue, until it is posted.
const draftKey = taskId => `dxhub-comment-draft:${taskId}`
const readDraft = taskId => {
  try {
    return sessionStorage.getItem(draftKey(taskId)) ?? ''
  } catch {
    return ''
  }
}
const keepDraft = (taskId, text) => {
  try {
    if (text) sessionStorage.setItem(draftKey(taskId), text)
    else sessionStorage.removeItem(draftKey(taskId))
  } catch {
    // Storage full or blocked: the draft simply lives as long as the panel.
  }
}

const when = at => (at.length > 10 ? `${formatShort(at.slice(0, 10))}, ${at.slice(11, 16)}` : formatShort(at))

/**
 * Comments of an issue, oldest first, and the box to add one as the signed-in member. The text takes
 * the description's formatting (**bold**, _italic_, lists, links). Ctrl/⌘ + Enter posts; Esc with
 * text typed stays in the box instead of closing the panel. `readOnly` lists the comments without the box.
 */
export default function Comments({ task, readOnly = false }) {
  const comments = task.comments ?? []
  const { params } = useHashRoute()
  const mode = mockMode(params)
  const [draft, setDraft] = useState(() => readDraft(task.id))
  const [sending, setSending] = useState(false)
  const [error, setError] = useState(null)
  const errorId = useId()
  useEffect(() => keepDraft(task.id, draft), [task.id, draft])
  const list = useRef(null)
  const box = useRef(null)
  const hintId = useId()
  const me = memberById[CURRENT_MEMBER_ID]
  const text = draft.trim()
  // Members a post would notify: everyone mentioned except the author.
  const notified = mentionedIds(draft).map(id => memberById[id]).filter(m => m && m.id !== CURRENT_MEMBER_ID)

  // The text stays in the box until the server takes it, so a failed send loses nothing.
  const post = () => {
    if (!text || sending) return
    setSending(true)
    setError(null)
    mockSend('comment:' + task.id, mode).then(
      () => {
        addComment(task.id, text)
        keepDraft(task.id, '') // also when the panel closed while it was sending
        setDraft('')
        setSending(false)
        box.current?.focus()
        requestAnimationFrame(() => list.current?.lastElementChild?.scrollIntoView({ block: 'nearest' }))
      },
      failure => {
        setSending(false)
        setError(failure.message)
      },
    )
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
      ) : <p className="hint">{readOnly ? 'No comments.' : 'No comments yet. Ask a question or note a decision here so it stays with the issue.'}</p>}

      {readOnly ? null : <form
        className="cm__compose"
        onSubmit={event => {
          event.preventDefault()
          post()
        }}
      >
        <Avatar name={me.name} size="sm" />
        <div className="cm__field">
          <MentionTextarea
            ref={box}
            className="input cm__input"
            aria-label={`Comment on ${task.id}`}
            aria-describedby={error ? `${errorId} ${hintId}` : hintId}
            aria-invalid={error ? true : undefined}
            readOnly={sending}
            rows={Math.min(8, Math.max(2, draft.split('\n').length))}
            maxLength={MAX}
            placeholder="Write a comment. Type @ to mention someone."
            value={draft}
            onChange={value => {
              setDraft(value)
              if (error) setError(null)
            }}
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
              {notified.length ? <span className="cm__notify">Notifies {notified.map(m => m.name).join(', ')}. </span> : null}
              <span className="cm__shortcut">{isMac ? '⌘' : 'Ctrl'}+Enter posts.</span>
              {draft.length > MAX * 0.8 ? <span className="mono"> {draft.length} / {MAX}</span> : null}
            </span>
            {/* While sending the button stays focusable (aria-disabled), so focus is not dropped on the page. */}
            <button type="submit" className="btn btn--primary btn--sm" disabled={!text && !sending} aria-disabled={sending || undefined} aria-busy={sending || undefined}>
              <Icon name={sending ? 'hourglass' : 'message-square'} />
              {sending ? 'Posting…' : 'Comment'}
            </button>
          </div>
          {error ? (
            <div id={errorId} className="cm__error" role="alert">
              <Icon name="triangle-alert" />
              <p>
                <strong>Comment not sent.</strong> {error} Your text is still in the box
                {error === 'You are offline.' ? '; send it again once you are back online.' : '.'}
              </p>
              <button type="button" className="btn btn--secondary btn--sm" onClick={post}>
                <Icon name="rotate-ccw" />
                Try again
              </button>
            </div>
          ) : null}
        </div>
      </form>}
    </div>
  )
}
