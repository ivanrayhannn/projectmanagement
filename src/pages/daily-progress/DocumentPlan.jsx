import { useMemo, useState } from 'react'
import Icon from '../../components/ui/Icon.jsx'
import Tag from '../../components/ui/Tag.jsx'
import { useRole } from '../../lib/permissions.js'
import { canLogProgress } from '../../store/actions.js'
import ResultForm from './ResultForm.jsx'
import ResultChange from './ResultChange.jsx'
import { withdrawResultChange } from '../../store/actions.js'
import { DOC_STATUS, DOC_STEPS } from '../../data/dailyProgress.js'
import { addDays, formatDate, formatShort, monthLabel, toDate, weekStart } from '../../lib/dates.js'
import { docRollup, docStatus, editableUntil, finishesOn, lateSteps, marksOf, openDays, picSummary, planSpan, reportWeeks } from '../../lib/dailyProgress.js'

const WINDOW_DAYS = 21
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const MARK_TEXT = {
  SP: 'start planned',
  P: 'finish planned',
  SPP: 'start and finish planned',
  IP: 'IS review planned',
  RP: 'user review planned',
  SR: 'started',
  R: 'finished',
  SRR: 'started and finished',
  IR: 'IS review done',
  RR: 'user review done',
}
// Plan marks a result is still missing for, on asOf, by the steps they stand for.
const PLAN_STEPS = { SP: ['start'], P: ['finish'], SPP: ['start', 'finish'], IP: ['isReview'], RP: ['userReview'] }

/**
 * Daily plan of the document phases (UR, DR), as in the team's Excel sheet: per function a plan row
 * and a result row with the day marks, the status on `asOf`, and the summaries the weekly report
 * takes (up to `cutoff`, the day before the weekly meeting).
 */
export default function DocumentPlan({ plan, asOf, cutoff, meetingDay, phaseLabel }) {
  const span = useMemo(() => planSpan(plan), [plan])
  // The grid opens on the weeks around asOf, or the end of a plan that is already over.
  const anchor = asOf < span.start ? span.start : asOf > span.end ? span.end : asOf
  const [from, setFrom] = useState(() => addDays(weekStart(anchor), -7))
  const [pic, setPic] = useState('all')
  const role = useRole()
  const canRecord = canLogProgress(role.id)
  // The Record progress panel: null when closed, else the function it opens on (or undefined).
  const [recording, setRecording] = useState(null)
  // The change request modal for a locked result: { no, step }, or null.
  const [asking, setAsking] = useState(null)
  const days = Array.from({ length: WINDOW_DAYS }, (_, i) => addDays(from, i))

  const statuses = new Map(plan.functions.map(f => [f.no, docStatus(f, asOf)]))
  const counts = Object.fromEntries(Object.keys(DOC_STATUS).map(s => [s, [...statuses.values()].filter(v => v === s).length]))
  const pics = [...new Set(plan.functions.map(f => f.vendorPic))].sort()
  const shown = plan.functions.filter(f => pic === 'all' || f.vendorPic === pic)
  const weeks = reportWeeks(span.start, span.end, meetingDay)
  const rollup = docRollup(plan, cutoff, weeks)
  const people = picSummary(plan, cutoff, asOf)
  const finishes = finishesOn({ functions: shown }, days)

  return (
    <div className="dp-doc">
      <section className="dp-stats" aria-label={`${phaseLabel} status on ${formatDate(asOf)}`}>
        {Object.entries(DOC_STATUS).map(([id, meta]) => (
          <div key={id} className={'dp-stat dp-stat--' + id}>
            <span className="label-sm">{meta.label}</span>
            <span className="dp-stat__value">{counts[id]}</span>
            <span className="hint">of {plan.functions.length} functions</span>
          </div>
        ))}
      </section>

      <section className="card" aria-labelledby="dp-grid-title">
        <div className="panel-head">
          <div className="panel-head__text">
            <h2 id="dp-grid-title" className="card-title">{phaseLabel} daily plan</h2>
            <span className="hint">
              {plan.title}, {formatDate(span.start)} to {formatDate(span.end)}. Each function has a plan row (P) and a result row (R). Status is as of {formatDate(asOf)}.
            </span>
          </div>
          <div className="wrap-row">
            {canRecord ? (
              <button type="button" className="btn btn--primary btn--sm" onClick={() => setRecording({})}>
                <Icon name="circle-check" />
                Record progress
              </button>
            ) : null}
            <label className="dp-field">
              <span className="label-sm">Vendor PIC</span>
              <select className="select-field" value={pic} onChange={e => setPic(e.target.value)}>
                <option value="all">Everyone</option>
                {pics.map(p => <option key={p} value={p}>{p}</option>)}
              </select>
            </label>
            <div className="dp-pager" role="group" aria-label="Weeks shown">
              <button type="button" className="btn btn--secondary btn--sm" onClick={() => setFrom(addDays(from, -7))}>
                <Icon name="arrow-left" />
                Earlier
              </button>
              <button type="button" className="btn btn--secondary btn--sm" onClick={() => setFrom(addDays(weekStart(anchor), -7))}>
                <Icon name="calendar-days" />
                {asOf === anchor ? 'This week' : 'Plan end'}
              </button>
              <button type="button" className="btn btn--secondary btn--sm" onClick={() => setFrom(addDays(from, 7))}>
                Later
                <Icon name="arrow-right" />
              </button>
            </div>
          </div>
        </div>

        <Legend openFrom={openDays(asOf)[0]} />

        <div className="table-scroll dp-grid-scroll" tabIndex={0} aria-label={`${phaseLabel} daily plan, ${formatShort(days[0])} to ${formatShort(days[days.length - 1])}`}>
          <table className="dp-grid">
            <caption className="sr-only">
              {phaseLabel} daily plan from {formatDate(days[0])} to {formatDate(days[days.length - 1])}: plan and result marks per function and day.
            </caption>
            <thead>
              <tr>
                <th scope="col" className="dp-grid__fn label-sm">Function</th>
                <th scope="col" className="dp-grid__kind label-sm"><span className="sr-only">Row</span></th>
                {days.map(day => (
                  <th key={day} scope="col" className={dayClass(day, asOf, cutoff)}>
                    <span className="dp-day__wd">{WEEKDAYS[toDate(day).getUTCDay()]}</span>
                    <span className="dp-day__num">{day.slice(8)}</span>
                    {day.slice(8) === '01' || day === days[0] ? <span className="dp-day__month">{monthLabel(day.slice(0, 7))}</span> : null}
                    {day === cutoff ? <span className="sr-only">, weekly report cutoff</span> : null}
                    {day === asOf ? <span className="sr-only">, today</span> : null}
                  </th>
                ))}
              </tr>
            </thead>
            {shown.map(f => (
              <FunctionRows key={f.no} fn={f} status={statuses.get(f.no)} days={days} asOf={asOf} cutoff={cutoff} onRecord={canRecord ? () => setRecording({ no: f.no }) : null} onWithdraw={canRecord ? () => withdrawResultChange(plan.id, f.no) : null} />
            ))}
            <tfoot>
              {['plan', 'result'].map(kind => (
                <tr key={kind}>
                  <th scope="row" colSpan={2} className="dp-grid__foot label-sm">{kind === 'plan' ? 'Finishes planned' : 'Finishes done'}</th>
                  {finishes.map(d => (
                    <td key={d.date} className={dayClass(d.date, asOf, cutoff) + ' num'}>
                      {kind === 'result' && d.date > asOf ? '' : d[kind] || ''}
                    </td>
                  ))}
                </tr>
              ))}
            </tfoot>
          </table>
        </div>
        {shown.length === 0 ? <p className="dp-empty hint">No functions for this PIC.</p> : null}
      </section>

      <ResultForm
        open={recording !== null}
        onClose={() => setRecording(null)}
        plan={plan}
        phaseLabel={phaseLabel}
        today={asOf}
        initialNo={recording?.no}
        onAsk={(no, step) => {
          setRecording(null)
          setAsking({ no, step })
        }}
      />
      <ResultChange
        open={asking !== null}
        onClose={() => setAsking(null)}
        plan={plan}
        fn={plan.functions.find(f => f.no === asking?.no) ?? null}
        step={asking?.step}
        today={asOf}
      />

      <div className="dp-summaries">
        <section className="card" aria-labelledby="dp-rollup-title">
          <div className="panel-head">
            <div className="panel-head__text">
              <h2 id="dp-rollup-title" className="card-title">Plan and result per week</h2>
              <span className="hint">
                Report weeks end on {WEEKDAYS[(meetingDay + 6) % 7]}, the day before the weekly meeting. To date counts up to {formatDate(cutoff)}.
              </span>
            </div>
          </div>
          <div className="table-scroll" tabIndex={0} aria-label="Plan and result per week">
            <table className="data-table dp-rollup">
              <thead>
                <tr>
                  <th scope="col" className="label-sm">Step</th>
                  <th scope="col" className="label-sm num">To date</th>
                  <th scope="col" className="label-sm num">Overall</th>
                  {weeks.map(w => (
                    <th key={w.end} scope="col" className={'label-sm num' + (w.end === cutoff ? ' is-cutoff' : '')}>
                      to {formatShort(w.end)}
                      {w.end === cutoff ? <span className="sr-only">, this report</span> : null}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rollup.map(r => (
                  <tr key={r.step + r.kind} className={r.kind === 'plan' ? 'dp-rollup__plan' : 'dp-rollup__result'}>
                    <th scope="row">
                      {r.kind === 'plan' ? <span className="dp-rollup__step">{r.label}</span> : null}
                      <span className="meta-text">{r.kind === 'plan' ? 'Plan' : 'Result'}</span>
                    </th>
                    <td className="num strong">{r.accum}</td>
                    <td className="num">{r.overall}</td>
                    {r.weeks.map((n, i) => (
                      <td key={weeks[i].end} className={'num' + (weeks[i].end === cutoff ? ' is-cutoff' : '')}>
                        {n === null ? <span className="meta-text" aria-label="not yet">·</span> : n}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section className="card" aria-labelledby="dp-pic-title">
          <div className="panel-head">
            <div className="panel-head__text">
              <h2 id="dp-pic-title" className="card-title">Per PIC</h2>
              <span className="hint">Documents planned and finished up to {formatDate(cutoff)}. Delayed: functions with a late step today.</span>
            </div>
          </div>
          <div className="table-scroll" tabIndex={0} aria-label="Per PIC">
            <table className="data-table">
              <thead>
                <tr>
                  <th scope="col" className="label-sm">Vendor PIC</th>
                  <th scope="col" className="label-sm num">Functions</th>
                  <th scope="col" className="label-sm num">Days</th>
                  <th scope="col" className="label-sm num">Plan</th>
                  <th scope="col" className="label-sm num">Result</th>
                  <th scope="col" className="label-sm num">Behind</th>
                  <th scope="col" className="label-sm num">Delayed</th>
                </tr>
              </thead>
              <tbody>
                {people.rows.map(r => <PicRow key={r.pic} row={r} />)}
              </tbody>
              <tfoot>
                <PicRow row={people.total} total />
              </tfoot>
            </table>
          </div>
        </section>
      </div>
    </div>
  )
}

function PicRow({ row, total = false }) {
  const behind = row.plan - row.result
  return (
    <tr className={total ? 'dp-total' : undefined}>
      <th scope="row">{row.pic}</th>
      <td className="num">{row.functions}</td>
      <td className="num">{row.effort}</td>
      <td className="num">{row.plan}</td>
      <td className="num">{row.result}</td>
      <td className={'num' + (behind > 0 ? ' dp-late' : '')}>{Math.max(0, behind)}</td>
      <td className={'num' + (row.delay ? ' dp-late' : '')}>{row.delay}</td>
    </tr>
  )
}

function dayClass(day, asOf, cutoff) {
  const weekend = [0, 6].includes(toDate(day).getUTCDay())
  return ['dp-day', weekend && 'is-weekend', day === asOf && 'is-today', day === cutoff && 'is-cutoff'].filter(Boolean).join(' ')
}

function FunctionRows({ fn, status, days, asOf, cutoff, onRecord, onWithdraw }) {
  const marks = marksOf(fn)
  const late = new Set(lateSteps(fn, asOf).map(s => s.id))
  const meta = DOC_STATUS[status]
  return (
    <tbody className="dp-fn">
      {['plan', 'result'].map(kind => (
        <tr key={kind} className={'dp-row dp-row--' + kind}>
          {kind === 'plan' ? (
            <th scope="rowgroup" rowSpan={2} className="dp-grid__fn">
              <span className="dp-fn__name">
                <span className="dp-fn__no">{fn.no}</span>
                {onRecord && (status !== 'finished' || DOC_STEPS.some(s => fn.result[s.id] && asOf <= editableUntil(fn.result[s.id]))) ? (
                  <button type="button" className="link-btn dp-fn__record" onClick={onRecord} title="Record progress">
                    {fn.name}
                    <span className="sr-only">, record progress</span>
                  </button>
                ) : fn.name}
              </span>
              <span className="dp-fn__status">
                <span className="meta-text">{fn.code} · {fn.effort} {fn.effort === 1 ? 'day' : 'days'}</span>
                <Tag tone={meta.tone}>{meta.label}</Tag>
              </span>
              <span className="dp-fn__meta meta-text">Vendor {fn.vendorPic} · User {fn.userPic}</span>
              {fn.change ? (
                <span className="dp-fn__meta dp-fn__change">
                  <Tag tone="warning" icon="hourglass">Change waiting</Tag>
                  <span className="meta-text">
                    {DOC_STEPS.find(s => s.id === fn.change.step)?.label} {formatShort(fn.change.from)} to {fn.change.to ? formatShort(fn.change.to) : 'not done'}
                  </span>
                  {onWithdraw ? <button type="button" className="link-btn" onClick={onWithdraw}>Withdraw<span className="sr-only"> the change request for {fn.name}</span></button> : null}
                </span>
              ) : null}
              {late.size ? <span className="dp-fn__meta meta-text dp-late">{DOC_STEPS.filter(s => late.has(s.id)).map(s => s.label).join(', ')} late</span> : null}
            </th>
          ) : null}
          <th scope="row" className="dp-grid__kind" title={kind === 'plan' ? 'Plan' : 'Result'}>
            <span aria-hidden="true">{kind === 'plan' ? 'P' : 'R'}</span>
            <span className="sr-only">{kind === 'plan' ? 'Plan' : 'Result'}</span>
          </th>
          {days.map(day => {
            const here = (marks.get(day) ?? []).filter(m => m.kind === kind)
            return (
              <td key={day} className={dayClass(day, asOf, cutoff)}>
                {here.map(m => {
                  const overdue = kind === 'plan' && day < asOf && PLAN_STEPS[m.code].some(s => late.has(s))
                  return (
                    <span key={m.code} className={'dp-mark dp-mark--' + kind + (overdue ? ' is-late' : '')} title={`${m.code}: ${MARK_TEXT[m.code]}${overdue ? ', not done yet' : ''}`}>
                      {m.code}
                      <span className="sr-only">, {MARK_TEXT[m.code]}{overdue ? ', not done yet' : ''}</span>
                    </span>
                  )
                })}
              </td>
            )
          })}
        </tr>
      ))}
    </tbody>
  )
}

function Legend({ openFrom }) {
  return (
    <ul className="dp-legend" aria-label="Marks">
      <li><span className="dp-mark dp-mark--plan">SP</span><span className="dp-mark dp-mark--plan">P</span><span className="dp-mark dp-mark--plan">SPP</span>Start, finish, both on one day (plan)</li>
      <li><span className="dp-mark dp-mark--result">SR</span><span className="dp-mark dp-mark--result">R</span><span className="dp-mark dp-mark--result">SRR</span>The same, done</li>
      <li><span className="dp-mark dp-mark--plan">IP</span><span className="dp-mark dp-mark--result">IR</span>IS review</li>
      <li><span className="dp-mark dp-mark--plan">RP</span><span className="dp-mark dp-mark--result">RR</span>User review</li>
      <li><span className="dp-mark dp-mark--plan is-late">P</span>Planned, not done yet</li>
      <li><span className="dp-legend__cutoff" aria-hidden="true"></span>Weekly report cutoff</li>
      <li><Icon name="lock" />Results before {formatShort(openFrom)} are locked (H+1); a change needs PM approval</li>
    </ul>
  )
}
