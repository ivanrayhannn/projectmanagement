import { useEffect, useState } from 'react'
import { isHandoffCandidate } from './model'
import { CompareButton } from './ComparePanel'
import { formatMarkedAt, HandoffBadge } from './HandoffBadge'
import { getFrameChangeState } from './selectors'
import { useStore, useStoreApi } from '../store/react'
import type { NodeId } from '../model/types'

/** Design-mode controls to hand a top-level frame off to development. */
export function HandoffSection({ id }: { id: NodeId }) {
  const api = useStoreApi()
  const doc = useStore((s) => s.document)
  const entry = useStore((s) => s.handoff[String(id)])
  const change = useStore((s) => getFrameChangeState(s, id))
  const [note, setNote] = useState(entry?.note ?? '')
  useEffect(() => setNote(entry?.note ?? ''), [id, entry?.note])

  if (!doc || !isHandoffCandidate(doc, id)) return null
  const s = () => api.getState()

  return (
    <section className="hf-section" data-testid="handoff-section" data-status={entry?.status ?? 'none'}>
      <h3 className="hf-heading">Handoff ke developer</h3>
      {entry ? (
        <>
          <div className="hf-status">
            <HandoffBadge status={entry.status} change={change} />
            <span className="hf-version">v{entry.version}</span>
          </div>
          <p className="hf-meta" data-testid="handoff-marked-at">
            Ditandai {formatMarkedAt(entry.markedAt)}
            {entry.completedAt && entry.status === 'completed' ? ` · selesai ${formatMarkedAt(entry.completedAt)}` : ''}
          </p>
          {change === 'changed' && (
            <p className="hf-meta hf-changed-hint" data-testid="handoff-changed-hint">
              Frame berubah sejak ditandai. Perbarui snapshot agar developer melihat versi terbaru.
            </p>
          )}
        </>
      ) : (
        <p className="hf-meta">Developer hanya melihat frame yang ditandai Ready for dev di Dev Mode.</p>
      )}
      <label className="hf-note">
        <span>Catatan (opsional)</span>
        <textarea
          rows={2}
          value={note}
          placeholder="Mis. state kosong belum final"
          data-testid="handoff-note"
          onChange={(e) => setNote(e.target.value)}
          onBlur={() => entry && s().setHandoffNote(id, note)}
        />
      </label>
      <div className="hf-actions">
        {entry ? (
          <>
            <CompareButton frameId={id} className="hf-compare-lg" />
            <button type="button" data-testid="handoff-remark" title="Ambil snapshot baru dari frame sekarang" onClick={() => s().remarkReady(id, note)}>
              {entry.status === 'completed' ? 'Tandai Ready lagi' : 'Perbarui snapshot'}
            </button>
            {entry.status === 'ready' && (
              <button type="button" data-testid="handoff-complete" onClick={() => s().markCompleted(id)}>Tandai selesai</button>
            )}
            <button type="button" className="hf-danger" data-testid="handoff-unmark" onClick={() => s().unmarkReadyForDev(id)}>Hapus tanda</button>
          </>
        ) : (
          <button type="button" className="hf-primary" data-testid="handoff-mark" onClick={() => s().markReadyForDev(id, note)}>
            Tandai Ready for dev
          </button>
        )}
      </div>
    </section>
  )
}
