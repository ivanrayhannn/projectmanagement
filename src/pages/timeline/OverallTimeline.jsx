import PageHeader from '../../components/ui/PageHeader.jsx'
import Segmented from '../../components/ui/Segmented.jsx'
import Gantt from '../../components/ui/Gantt.jsx'
import { timelineRows, TIMELINE_GROUPS } from '../../data/timeline.js'
import { useDb } from '../../store/db.js'
import { setHashParams, useHashRoute } from '../../lib/useHashRoute.js'

/** Route "/timeline": every project (by category) and active maintenance agreement on one Gantt. */
export default function OverallTimeline() {
  const db = useDb()
  const { params } = useHashRoute()
  const group = TIMELINE_GROUPS.some(g => g.value === params.get('group')) ? params.get('group') : 'all'
  const setGroup = value => setHashParams({ group: value === 'all' ? null : value })
  const all = timelineRows(db)
  const rows = all.filter(r => group === 'all' || r.groupKey === group)
  const options = [
    { value: 'all', label: 'All', count: all.length },
    ...TIMELINE_GROUPS.map(g => ({ ...g, count: all.filter(r => r.groupKey === g.value).length })),
  ]

  return (
    <main className="page">
      <div className="layout-stack">
        <PageHeader
          eyebrow="Overview · Sep 2026 – Jun 2027"
          eyebrowIcon="calendar-range"
          title="Overall Timeline"
          summary="DX After Order, DX Before Order and CR projects plus active maintenance agreements on one timeline."
        />
        <section className="card" style={{ overflow: 'hidden' }} aria-labelledby="tl-title">
          <div className="panel-head">
            <div className="panel-head__text">
              <h2 id="tl-title" className="card-title">Timeline</h2>
              <span className="hint">Bars run from start to target go-live or contract end · click a name to open it</span>
            </div>
            <Segmented label="Timeline group" options={options} value={group} onChange={setGroup} />
          </div>
          <div className="table-scroll">
            <Gantt rows={rows} from="2026-09" to="2027-06" label="Overall timeline" />
          </div>
        </section>
      </div>
    </main>
  )
}
