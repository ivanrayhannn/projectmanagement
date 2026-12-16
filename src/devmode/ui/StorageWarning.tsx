import { useEffect, useState } from 'react'
import { onStorageWriteFailure, storageWriteFailed } from '../store/storage'

export const STORAGE_FULL_TEXT = 'Penyimpanan lokal penuh — data hanya tersimpan sementara'

/** One-time warning when localStorage refuses a write (quota exceeded or blocked). */
export function StorageWarning() {
  const [open, setOpen] = useState(storageWriteFailed)
  useEffect(() => onStorageWriteFailure(() => setOpen(true)), [])
  useEffect(() => {
    if (!open) return
    const t = setTimeout(() => setOpen(false), 8000)
    return () => clearTimeout(t)
  }, [open])
  if (!open) return null
  return (
    <div className="storage-warning" role="alert" data-testid="storage-warning">
      <span>{STORAGE_FULL_TEXT}</span>
      <button type="button" aria-label="Tutup peringatan" onClick={() => setOpen(false)}>×</button>
    </div>
  )
}
