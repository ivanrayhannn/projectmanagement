import Icon from '../../components/ui/Icon.jsx'
import PageHeader from '../../components/ui/PageHeader.jsx'
import Segmented from '../../components/ui/Segmented.jsx'
import { usageTone } from '../../components/ui/UsageMeter.jsx'
import { BASIS_UNIT } from '../../data/maintenance.js'
import { getAgreement, memberById } from '../../data/lookup.js'
import { useDb } from '../../store/db.js'
import { reportMonths } from './reportMonths.js'
import { setHashParams, useHashRoute } from '../../lib/useHashRoute.js'
import { formatShort, monthLabel } from '../../lib/dates.js'
import { downloadCsv } from '../../lib/exportCsv.js'
import './monthly-report.css'

function perContract(db, month) {
  return db.agreements.map(ma => {
    const entries = db.reportEntries.filter(e => e.maId === ma.id && e.date.startsWith(month))
    const used = entries.reduce((sum, e) => sum + e.qty, 0)
    return { ma, used, entries: entries.length, pct: Math.round((ma.used / ma.quota) * 100) }
  }).filter(row => row.entries > 0)
}

/** Route "/reports": monthly usage report per contract or per work date, exportable to Excel (CSV). */
export default function MonthlyReport() {
  const db = useDb()
  const { params } = useHashRoute()
  const months = reportMonths(db.reportEntries)
  const month = months.includes(params.get('month')) ? params.get('month') : months[months.length - 1]
  const setMonth = value => setHashParams({ month: value })
  const view = params.get('view') === 'date' ? 'date' : 'contract'
  const setView = value => setHashParams({ view: value === 'contract' ? null : value })
  const contracts = perContract(db, month)
  const entries = db.reportEntries.filter(e => e.date.startsWith(month)).sort((a, b) => a.date.localeCompare(b.date))

  function exportReport() {
    if (view === 'contract') {
      downloadCsv(`dx-monthly-report-${month}-per-kontrak.csv`,
        ['Contract', 'Name', 'Client', 'Type', 'Unit', 'Used this month', 'Entries', 'Used to date', 'Quota'],
        contracts.map(r => [r.ma.id, r.ma.name, r.ma.client, r.ma.party, BASIS_UNIT[r.ma.basis], r.used, r.entries, r.ma.used, r.ma.quota]))
    } else {
      downloadCsv(`dx-monthly-report-${month}-per-tanggal.csv`,
        ['Date', 'Contract', 'PIC', 'Activity', 'Quantity', 'Unit'],
        entries.map(e => [e.date, e.maId, memberById[e.member].name, e.activity, e.qty, BASIS_UNIT[getAgreement(e.maId).basis]]))
    }
  }

  return (
    <main className="page">
      <div className="layout-stack">
        <PageHeader
          eyebrow={`Reporting · ${monthLabel(month, true)}`}
          eyebrowIcon="file-spreadsheet"
          title="Monthly Report"
          summary="Contract usage for the month from reviewed work entries, per contract or per work date."
          actions={
            <button type="button" className="btn btn--primary" onClick={exportReport}>
              <Icon name="download" />
              Export Excel
            </button>
          }
        />

        <section className="card mr-report" aria-labelledby="mr-title">
          <div className="panel-head">
            <div className="panel-head__text">
              <h2 id="mr-title" className="card-title">{monthLabel(month, true)}</h2>
              <span className="hint">{entries.length} entries · {contracts.length} contracts</span>
            </div>
            <div className="wrap-row">
              <Segmented label="Month" options={months.slice(-4).map(m => ({ value: m, label: monthLabel(m) }))} value={month} onChange={setMonth} />
              <Segmented label="Report view" options={[{ value: 'contract', label: 'Per kontrak' }, { value: 'date', label: 'Per tanggal kerja' }]} value={view} onChange={setView} />
            </div>
          </div>
          <div className="table-scroll">
            {view === 'contract' ? (
              <table className="data-table">
                <thead>
                  <tr>
                    <th scope="col" className="label-mono">Contract</th>
                    <th scope="col" className="label-mono">Type</th>
                    <th scope="col" className="label-mono num">This month</th>
                    <th scope="col" className="label-mono num">Entries</th>
                    <th scope="col" className="label-mono num">Used to date</th>
                    <th scope="col" className="label-mono num">Quota</th>
                    <th scope="col" className="label-mono num">Usage</th>
                  </tr>
                </thead>
                <tbody>
                  {contracts.map(r => (
                    <tr key={r.ma.id}>
                      <td>
                        <span className="mr-contract">
                          <a href={`#/maintenance?id=${r.ma.id}`} className="mr-contract__link">{r.ma.name}</a>
                          <span className="mono-faint">{r.ma.id} · {r.ma.client}</span>
                        </span>
                      </td>
                      <td>{r.ma.party} · {BASIS_UNIT[r.ma.basis]}</td>
                      <td className="num">{r.used} {BASIS_UNIT[r.ma.basis]}</td>
                      <td className="num">{r.entries}</td>
                      <td className="num">{r.ma.used}</td>
                      <td className="num">{r.ma.quota}</td>
                      <td className="num" style={{ color: usageTone(r.pct) }}>{r.pct}%</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <table className="data-table">
                <thead>
                  <tr>
                    <th scope="col" className="label-mono">Date</th>
                    <th scope="col" className="label-mono">Contract</th>
                    <th scope="col" className="label-mono">PIC</th>
                    <th scope="col" className="label-mono">Activity</th>
                    <th scope="col" className="label-mono num">Quantity</th>
                  </tr>
                </thead>
                <tbody>
                  {entries.map(e => (
                    <tr key={(e.worklogId ?? '') + e.date + e.maId + e.member + e.activity}>
                      <td className="mono">{formatShort(e.date)}</td>
                      <td><span className="mono-faint">{e.maId}</span> {getAgreement(e.maId).name}</td>
                      <td>{memberById[e.member].name.split(' ')[0]}</td>
                      <td>{e.activity}</td>
                      <td className="num">{e.qty} {BASIS_UNIT[getAgreement(e.maId).basis]}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </section>
        <p className="hint">Export downloads the current view as CSV, which opens directly in Excel.</p>
      </div>
    </main>
  )
}
