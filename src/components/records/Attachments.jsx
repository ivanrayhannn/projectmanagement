import { useId, useRef, useState } from 'react'
import Icon from '../ui/Icon.jsx'
import { memberById } from '../../data/lookup.js'
import { addAttachment, removeAttachment } from '../../store/actions.js'
import { formatShort } from '../../lib/dates.js'
import { mockMode, mockSend } from '../../lib/mockApi.js'
import { useHashRoute } from '../../lib/useHashRoute.js'

export const MAX_BYTES = 10 * 1024 * 1024
const TYPES = ['pdf', 'doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx', 'csv', 'txt', 'png', 'jpg', 'jpeg', 'gif', 'webp', 'zip']
const ICONS = { png: 'image', jpg: 'image', jpeg: 'image', gif: 'image', webp: 'image', xls: 'file-spreadsheet', xlsx: 'file-spreadsheet', csv: 'file-spreadsheet' }

const extension = name => (name.includes('.') ? name.split('.').pop().toLowerCase() : '')

export function formatBytes(bytes) {
  if (bytes == null) return ''
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

// Files uploaded in this browser tab can be opened; the prototype keeps no file contents.
const opened = new Map()

/** Why a file cannot be attached, or null when it can. */
function problem(file, names) {
  if (!TYPES.includes(extension(file.name))) return 'This file type is not allowed.'
  if (file.size > MAX_BYTES) return `It is ${formatBytes(file.size)}; the limit is ${formatBytes(MAX_BYTES)}.`
  if (file.size === 0) return 'The file is empty.'
  if (names.has(file.name.toLowerCase())) return 'A file with this name is already attached.'
  return null
}

/**
 * Attachments of an issue: drop files on the zone or choose them, each checked for type and size and
 * uploaded on its own. A failed upload keeps its row with Try again; a refused file says why.
 */
export default function Attachments({ task }) {
  const files = task.attachments ?? []
  const { params } = useHashRoute()
  const mode = mockMode(params)
  const [pending, setPending] = useState([]) // { key, file, status: 'uploading' | 'failed' | 'refused', reason }
  const [over, setOver] = useState(false)
  const [confirming, setConfirming] = useState(null)
  const input = useRef(null)
  const hintId = useId()

  const patch = (key, next) => setPending(list => list.map(p => (p.key === key ? { ...p, ...next } : p)))
  const upload = item => {
    patch(item.key, { status: 'uploading', reason: null })
    mockSend(`upload:${task.id}:${item.file.name}`, mode).then(
      () => {
        const saved = addAttachment(task.id, { name: item.file.name, kind: extension(item.file.name).toUpperCase(), size: item.file.size })
        opened.set(saved.id, URL.createObjectURL(item.file))
        setPending(list => list.filter(p => p.key !== item.key))
      },
      failure => patch(item.key, { status: 'failed', reason: failure.message }),
    )
  }

  const take = list => {
    const names = new Set([...files, ...pending.filter(p => p.status !== 'refused').map(p => p.file)].map(f => f.name.toLowerCase()))
    const items = [...list].map((file, i) => {
      const reason = problem(file, names)
      names.add(file.name.toLowerCase())
      return { key: `${Date.now()}-${i}-${file.name}`, file, status: reason ? 'refused' : 'uploading', reason }
    })
    setPending(current => [...current, ...items])
    items.filter(i => i.status === 'uploading').forEach(upload)
  }

  return (
    <div className="att">
      {files.length ? (
        <ul className="att__list">
          {files.map(file => {
            const key = file.id ?? file.name
            const url = file.id ? opened.get(file.id) : null
            const by = file.by ? memberById[file.by]?.name.split(' ')[0] : null
            return (
              <li key={key}>
                <Icon name={ICONS[extension(file.name)] ?? 'file-text'} />
                <div className="att__main">
                  {url ? <a className="att__name" href={url} target="_blank" rel="noopener noreferrer">{file.name}</a> : <span className="att__name">{file.name}</span>}
                  <span className="mono-faint">
                    {[file.kind, formatBytes(file.size), by && file.at ? `${by}, ${formatShort(file.at)}` : null].filter(Boolean).join(' · ')}
                  </span>
                </div>
                {confirming === key ? (
                  <span className="att__confirm" role="group" aria-label={`Remove ${file.name}?`}>
                    <span className="hint">Remove?</span>
                    <button type="button" className="btn btn--secondary btn--sm" onClick={() => setConfirming(null)} autoFocus>Keep</button>
                    <button
                      type="button"
                      className="btn btn--danger btn--sm"
                      onClick={() => {
                        removeAttachment(task.id, key)
                        setConfirming(null)
                      }}
                    >
                      Remove
                    </button>
                  </span>
                ) : (
                  <button type="button" className="att__icon-btn" aria-label={`Remove ${file.name}`} title="Remove" onClick={() => setConfirming(key)}>
                    <Icon name="trash-2" />
                  </button>
                )}
              </li>
            )
          })}
        </ul>
      ) : null}

      {pending.length ? (
        <ul className="att__list att__list--pending" aria-live="polite">
          {pending.map(item => (
            <li key={item.key} className={'is-' + item.status}>
              <Icon name={item.status === 'uploading' ? 'hourglass' : 'triangle-alert'} />
              <div className="att__main">
                <span className="att__name">{item.file.name}</span>
                <span className={item.status === 'uploading' ? 'mono-faint' : 'att__reason'}>
                  {item.status === 'uploading' ? `Uploading · ${formatBytes(item.file.size)}`
                    : item.status === 'failed' ? `Upload failed. ${item.reason}` : `Not attached. ${item.reason}`}
                </span>
                {item.status === 'uploading' ? <span className="att__bar" aria-hidden="true"><span /></span> : null}
              </div>
              {item.status === 'failed' ? (
                <button type="button" className="btn btn--secondary btn--sm" onClick={() => upload(item)}>
                  <Icon name="rotate-ccw" />
                  Try again
                </button>
              ) : null}
              {item.status !== 'uploading' ? (
                <button type="button" className="att__icon-btn" aria-label={`Dismiss ${item.file.name}`} title="Dismiss" onClick={() => setPending(list => list.filter(p => p.key !== item.key))}>
                  <Icon name="x" />
                </button>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}

      {!files.length && !pending.length ? <p className="hint">No attachments yet.</p> : null}

      <label
        className={'att__drop' + (over ? ' is-over' : '')}
        onDragOver={event => {
          event.preventDefault()
          setOver(true)
        }}
        onDragLeave={() => setOver(false)}
        onDrop={event => {
          event.preventDefault()
          setOver(false)
          if (event.dataTransfer.files?.length) take(event.dataTransfer.files)
        }}
      >
        <Icon name="upload" />
        <span>
          <span><strong>Drop files here</strong> or <span className="att__choose">choose files</span></span>
          <span id={hintId} className="hint att__rules">PDF, Office, images, CSV, TXT or ZIP · up to {formatBytes(MAX_BYTES)} each</span>
        </span>
        <input
          ref={input}
          type="file"
          multiple
          className="sr-only"
          aria-describedby={hintId}
          accept={TYPES.map(t => '.' + t).join(',')}
          onChange={event => {
            if (event.target.files?.length) take(event.target.files)
            event.target.value = ''
          }}
        />
      </label>
    </div>
  )
}
