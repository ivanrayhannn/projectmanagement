import { useId, useRef, useState } from 'react'
import Icon from '../ui/Icon.jsx'
import { memberById } from '../../data/lookup.js'
import { addAttachment, removeAttachment } from '../../store/actions.js'
import { formatShort } from '../../lib/dates.js'
import { mockMode, mockSend } from '../../lib/mockApi.js'
import { useHashRoute } from '../../lib/useHashRoute.js'
import { FORMATS, checkContent, checkMeta, extensionOf, formatBytes, readHead, rulesText } from '../../lib/fileRules.js'

const ICONS = { png: 'image', jpg: 'image', jpeg: 'image', xlsx: 'file-spreadsheet' }

// Files uploaded in this browser tab can be opened; the prototype keeps no file contents.
const opened = new Map()

/**
 * Attachments of an issue: drop files on the zone or choose them. Each is checked by lib/fileRules
 * (name, type, size, then its first bytes) and uploaded on its own. A failed upload keeps its row with
 * Try again; a refused file says why. `readOnly` lists the files without the drop zone or Remove.
 */
export default function Attachments({ task, readOnly = false }) {
  const files = task.attachments ?? []
  const { params } = useHashRoute()
  const mode = mockMode(params)
  const [pending, setPending] = useState([]) // { key, file, status: 'checking' | 'uploading' | 'failed' | 'refused', reason }
  const [over, setOver] = useState(false)
  const [confirming, setConfirming] = useState(null)
  const input = useRef(null)
  const hintId = useId()

  const patch = (key, next) => setPending(list => list.map(p => (p.key === key ? { ...p, ...next } : p)))
  const upload = item => {
    patch(item.key, { status: 'uploading', reason: null })
    mockSend(`upload:${task.id}:${item.file.name}`, mode).then(
      () => {
        const saved = addAttachment(task.id, { name: item.file.name, kind: extensionOf(item.file.name).toUpperCase(), size: item.file.size })
        if (!saved) return patch(item.key, { status: 'refused', reason: 'Your role cannot add files to this issue.' })
        opened.set(saved.id, URL.createObjectURL(item.file))
        setPending(list => list.filter(p => p.key !== item.key))
      },
      failure => patch(item.key, { status: 'failed', reason: failure.message }),
    )
  }

  // Name and size first, for the whole batch against the names the issue holds (files waiting too);
  // then the first bytes of each file that passed, before it is sent.
  const take = list => {
    const holding = [...files, ...pending.filter(p => p.status !== 'refused').map(p => p.file)]
    const taken = { names: new Set(holding.map(f => f.name.toLowerCase())) }
    const items = [...list].map((file, i) => {
      const reason = checkMeta(file, taken)
      return { key: `${Date.now()}-${i}-${file.name}`, file, status: reason ? 'refused' : 'checking', reason }
    })
    setPending(current => [...current, ...items])
    items.filter(i => i.status === 'checking').forEach(item => {
      readHead(item.file).then(
        head => {
          const reason = checkContent(extensionOf(item.file.name), head)
          if (reason) patch(item.key, { status: 'refused', reason })
          else upload(item)
        },
        () => patch(item.key, { status: 'refused', reason: 'The file could not be read. It may have moved or changed; choose it again.' }),
      )
    })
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
                <Icon name={ICONS[extensionOf(file.name)] ?? 'file-text'} />
                <div className="att__main">
                  {url ? <a className="att__name" href={url} target="_blank" rel="noopener noreferrer">{file.name}</a> : <span className="att__name">{file.name}</span>}
                  <span className="mono-faint">
                    {[file.kind, formatBytes(file.size), by && file.at ? `${by}, ${formatShort(file.at)}` : null].filter(Boolean).join(' · ')}
                  </span>
                </div>
                {readOnly ? null : confirming === key ? (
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
              <Icon name={item.status === 'uploading' || item.status === 'checking' ? 'hourglass' : 'triangle-alert'} />
              <div className="att__main">
                <span className="att__name">{item.file.name}</span>
                <span className={item.status === 'uploading' || item.status === 'checking' ? 'mono-faint' : 'att__reason'}>
                  {item.status === 'checking' ? `Checking · ${formatBytes(item.file.size)}`
                    : item.status === 'uploading' ? `Uploading · ${formatBytes(item.file.size)}`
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
              {item.status === 'failed' || item.status === 'refused' ? (
                <button type="button" className="att__icon-btn" aria-label={`Dismiss ${item.file.name}`} title="Dismiss" onClick={() => setPending(list => list.filter(p => p.key !== item.key))}>
                  <Icon name="x" />
                </button>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}

      {!files.length && !pending.length ? <p className="hint">{readOnly ? 'No attachments.' : 'No attachments yet.'}</p> : null}

      {readOnly ? null : <label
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
          <span id={hintId} className="hint att__rules">{rulesText()}</span>
        </span>
        <input
          ref={input}
          type="file"
          multiple
          className="sr-only"
          aria-describedby={hintId}
          accept={Object.keys(FORMATS).map(t => '.' + t).join(',')}
          onChange={event => {
            if (event.target.files?.length) take(event.target.files)
            event.target.value = ''
          }}
        />
      </label>}
    </div>
  )
}
