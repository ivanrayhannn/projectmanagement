import { useState } from 'react'
import Icon from '../../components/ui/Icon.jsx'
import Modal from '../../components/ui/Modal.jsx'
import Segmented from '../../components/ui/Segmented.jsx'
import Tag from '../../components/ui/Tag.jsx'
import { IMPORT_COLUMNS, SAMPLE_SHEET, readFunctionSheet, summarizeImport } from '../../lib/functionImport.js'
import { useDb } from '../../store/db.js'
import { importFunctions } from '../../store/actions.js'
import { downloadFunctionTemplate } from './excel.js'

const ACTIONS = {
  new: { label: 'New', tone: 'positive' },
  update: { label: 'Update', tone: 'info' },
  unchanged: { label: 'Unchanged', tone: 'neutral' },
  error: { label: 'Error', tone: 'danger' },
}

// The xlsx reader loads on first use, like the CR template.
const loadReader = () => import('../../lib/xlsx/read.js')

/** Reads the first sheet that has a Function List header row. Throws with a readable message. */
async function readFile(file) {
  if (!/\.xlsx$/i.test(file.name)) throw new Error(`${file.name} is not an .xlsx file. Save it from Excel as .xlsx and try again.`)
  if (file.size > 25 * 1024 * 1024) throw new Error(`${file.name} is larger than 25 MB.`)
  const { readXlsx } = await loadReader()
  const { sheets } = readXlsx(await file.arrayBuffer())
  for (const sheet of sheets.filter(s => !s.hidden)) {
    const found = readFunctionSheet(sheet.rows)
    if (found) return { fileName: file.name, sheetName: sheet.name, rows: found.rows }
  }
  throw new Error(`No sheet in ${file.name} has the Function List headers (Module, Code, Function name, …).`)
}

function Picker({ onRead, onSample, error, busy }) {
  const [over, setOver] = useState(false)
  return (
    <div className="fi-pick">
      <label
        className={'fi-drop' + (over ? ' is-over' : '')}
        onDragOver={event => { event.preventDefault(); setOver(true) }}
        onDragLeave={() => setOver(false)}
        onDrop={event => {
          event.preventDefault()
          setOver(false)
          onRead(event.dataTransfer.files?.[0])
        }}
      >
        <Icon name="file-spreadsheet" />
        <strong>{busy ? 'Reading the file…' : 'Drop an .xlsx file here or choose one'}</strong>
        <span className="hint">One row per function. Existing codes are updated, new codes are added. Nothing is saved before you confirm.</span>
        <span className="btn btn--secondary btn--sm">
          <Icon name="upload" />
          Choose file
        </span>
        <input
          type="file"
          className="sr-only"
          accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
          onChange={event => {
            const file = event.target.files?.[0]
            event.target.value = ''
            onRead(file)
          }}
        />
      </label>
      {error ? <p className="field__error" role="alert">{error}</p> : null}
      <div className="fi-columns">
        <span className="label-mono">Columns read</span>
        <span className="wrap-row">
          {IMPORT_COLUMNS.map(c => <Tag key={c.key} tone={['module', 'code', 'name'].includes(c.key) ? 'accent' : 'neutral'}>{c.label}</Tag>)}
        </span>
        <span className="hint">Module, Code and Function name are required for new rows; blank cells keep the current value.</span>
      </div>
      <div className="wrap-row fi-pick__links">
        <button type="button" className="btn btn--ghost btn--sm" onClick={downloadFunctionTemplate}>
          <Icon name="download" />
          Download template
        </button>
        <button type="button" className="link-btn" onClick={onSample}>No file at hand? Use sample data</button>
      </div>
    </div>
  )
}

function Summary({ summary, source, onBack, onImport }) {
  const [show, setShow] = useState(summary.counts.error ? 'error' : 'all')
  const ready = summary.counts.new + summary.counts.update
  const rows = summary.rows.filter(r => show === 'all' || r.action === show)
  const options = [
    { value: 'all', label: 'All', count: summary.rows.length },
    ...Object.entries(ACTIONS).map(([value, meta]) => ({ value, label: meta.label, count: summary.counts[value] })),
  ]
  return (
    <div className="fi-summary">
      <p className="mono-faint">{source}</p>
      <div className="fi-counts">
        {Object.entries(ACTIONS).map(([key, meta]) => (
          <div key={key} className={'fi-count tone-' + meta.tone}>
            <strong>{summary.counts[key]}</strong>
            <span>{meta.label}</span>
          </div>
        ))}
      </div>
      {summary.newModules.length ? (
        <p className="fi-note">
          <Icon name="info" />
          <span>New {summary.newModules.length === 1 ? 'module' : 'modules'} will be created: <strong>{summary.newModules.join(', ')}</strong>.</span>
        </p>
      ) : null}
      {summary.counts.error ? (
        <p className="fi-note fi-note--error">
          <Icon name="triangle-alert" />
          <span>{summary.counts.error} {summary.counts.error === 1 ? 'row has' : 'rows have'} errors and will be skipped. Fix them in Excel and upload again, or import the valid rows now.</span>
        </p>
      ) : null}

      <Segmented label="Show rows" options={options} value={show} onChange={setShow} />
      <div className="table-scroll fi-table-scroll">
        <table className="data-table fi-table">
          <thead>
            <tr>
              <th scope="col" className="label-mono num">Line</th>
              <th scope="col" className="label-mono">Code · function</th>
              <th scope="col" className="label-mono">Module</th>
              <th scope="col" className="label-mono">Result</th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 ? <tr><td colSpan={4} className="empty">No rows here.</td></tr> : null}
            {rows.map(r => (
              <tr key={r.line}>
                <td className="num mono-faint">{r.line}</td>
                <td>
                  <span className="fi-fn">
                    <span>{r.name}</span>
                    <span className="mono-faint">{r.code}{r.parentCode ? ` · under ${r.parentCode}` : ''}</span>
                  </span>
                </td>
                <td>{r.moduleName || <span className="hint">Not set</span>}</td>
                <td>
                  <Tag tone={ACTIONS[r.action].tone}>{ACTIONS[r.action].label}</Tag>
                  {r.errors.length ? (
                    <ul className="fi-errors">{r.errors.map(e => <li key={e}>{e}</li>)}</ul>
                  ) : null}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="form__actions">
        <button type="button" className="btn btn--secondary" onClick={onBack}>Choose another file</button>
        <button type="button" className="btn btn--primary" disabled={ready === 0} onClick={onImport}>
          <Icon name="upload" />
          {ready === 0 ? 'Nothing to import' : `Import ${ready} ${ready === 1 ? 'row' : 'rows'}`}
        </button>
      </div>
    </div>
  )
}

/** Import Excel into the Function List of one project: pick a file, check the summary, confirm. */
export default function FunctionImport({ open, onClose, project }) {
  const db = useDb()
  const [read, setRead] = useState(null) // { fileName, sheetName, rows }
  const [error, setError] = useState(null)
  const [busy, setBusy] = useState(false)
  const summary = read ? summarizeImport(read.rows, { projectId: project.id, modules: db.modules, functions: db.functions }) : null

  const close = () => {
    setRead(null)
    setError(null)
    onClose()
  }

  async function onRead(file) {
    if (!file) return
    setBusy(true)
    setError(null)
    try {
      setRead(await readFile(file))
    } catch (e) {
      setError(e.message || 'This file could not be read.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal open={open} onClose={close} wide eyebrow={`${project.code} · Function List`} title="Import from Excel">
      {summary ? (
        <Summary
          summary={summary}
          source={`${read.fileName} · sheet “${read.sheetName}” · ${read.rows.length} rows`}
          onBack={() => setRead(null)}
          onImport={() => {
            importFunctions(project.id, summary)
            close()
          }}
        />
      ) : (
        <Picker
          busy={busy}
          error={error}
          onRead={onRead}
          onSample={() => setRead({ fileName: 'sample-function-list.xlsx', sheetName: 'Function List', rows: readFunctionSheet(SAMPLE_SHEET).rows })}
        />
      )}
    </Modal>
  )
}
