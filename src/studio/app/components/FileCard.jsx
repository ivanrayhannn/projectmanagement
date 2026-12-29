import { useEffect, useRef, useState } from 'react'
import { avatarClass, initials, relative } from '../format.js'
import { Icon } from '../icons.jsx'

/** Actions menu of a card (outside the card link, so the link holds no other controls). */
function CardMenu({ label, items }) {
  const [open, setOpen] = useState(false)
  const button = useRef(null)
  const menu = useRef(null)
  useEffect(() => {
    if (!open) return
    menu.current?.querySelector('[role=menuitem]')?.focus()
    const away = e => {
      if (!menu.current?.contains(e.target) && !button.current?.contains(e.target)) setOpen(false)
    }
    document.addEventListener('mousedown', away)
    return () => document.removeEventListener('mousedown', away)
  }, [open])
  const onKey = e => {
    const all = [...menu.current.querySelectorAll('[role=menuitem]')]
    const at = all.indexOf(document.activeElement)
    if (e.key === 'Escape') {
      e.preventDefault()
      setOpen(false)
      button.current?.focus()
    } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault()
      all[(at + (e.key === 'ArrowDown' ? 1 : -1) + all.length) % all.length].focus()
    } else if (e.key === 'Tab') setOpen(false)
  }
  return (
    <div className="more">
      <button ref={button} type="button" className="more-btn" aria-haspopup="menu" aria-expanded={open} aria-label={label} onClick={() => setOpen(v => !v)}>
        {Icon.more()}
      </button>
      {open && (
        <div ref={menu} className="menu card-menu" role="menu" aria-label={label} onKeyDown={onKey}>
          {items.map(item => (
            <button key={item.label} role="menuitem" type="button" tabIndex={-1} className={item.danger ? 'danger' : undefined} onClick={() => { setOpen(false); item.onSelect() }}>
              {item.label}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

/** Thumbnail of the current version, or an empty frame when the version has none. */
export function Thumb({ url, children }) {
  const [broken, setBroken] = useState(false)
  return (
    <div className="th">
      {url && !broken ? <img src={url} alt="" loading="lazy" onError={() => setBroken(true)} /> : <span className="th-empty">{Icon.file(28)}<span>Belum ada pratinjau</span></span>}
      {children}
    </div>
  )
}

/** One design file in the Home grid. scope: mine | shared | trash. */
export default function FileCard({ file, scope, me, actions }) {
  const v = file.currentVersion
  const byMe = v?.createdBy?.id === me.id
  const who = byMe ? 'Anda' : v?.createdBy?.name
  const verb = v?.no === 1 ? (file.source === 'created' ? 'Dibuat' : 'Diimpor') : 'Diubah'
  const body = (
    <>
      <Thumb url={file.thumbnailUrl}>
        {scope === 'shared' && <span className={`tag role ${file.myRole === 'editor' ? 'edit' : 'view'}`}>{file.myRole === 'editor' ? 'Editor' : 'Viewer'}</span>}
      </Thumb>
      <div className="nm">{Icon.file()}<span>{file.name}</span></div>
      {scope === 'shared' && (
        <div className="owner"><span className={`av ${avatarClass(file.owner.id)}`} aria-hidden="true">{initials(file.owner.name)}</span>Milik {file.owner.name}</div>
      )}
      <div className="facts">
        {v && <span>Versi {v.no}</span>}
        {scope === 'trash' ? (
          <span>Dihapus {relative(file.deletedAt)}</span>
        ) : (
          v && <span>{verb} <b>{who}</b>, {relative(v.createdAt)}</span>
        )}
        {scope === 'mine' && <span>{file.shareCount ? `Dibagikan ke ${file.shareCount} orang` : 'Belum dibagikan'}</span>}
      </div>
      {file.source === 'imported_fig' && <span className="imp">{Icon.download(12)}Diimpor dari Figma (.fig)</span>}
      {file.source === 'imported_figcraft' && <span className="imp">{Icon.download(12)}Diimpor dari .figcraft</span>}
    </>
  )
  return (
    <li className="card">
      {scope === 'trash' ? (
        <div className="file trash">
          {body}
          <div className="card-acts">
            <button type="button" className="btn" onClick={() => actions.restore(file)}>Pulihkan</button>
          </div>
        </div>
      ) : (
        <a className="file" href={`#/file/${file.id}`}>{body}</a>
      )}
      {scope !== 'trash' && (
        <CardMenu
          label={`Aksi untuk ${file.name}`}
          items={[
            ...(scope === 'mine' ? [{ label: 'Ganti nama', onSelect: () => actions.rename(file) }] : []),
            { label: 'Duplikat', onSelect: () => actions.duplicate(file) },
            ...(scope === 'mine' ? [{ label: 'Pindahkan ke Sampah', danger: true, onSelect: () => actions.remove(file) }] : []),
          ]}
        />
      )}
    </li>
  )
}
