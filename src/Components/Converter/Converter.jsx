"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import Sheet from './Sheet'
import KeysPanel from './KeysPanel'
import Preview from './Preview'
import Actions, { baseName } from './Actions'
import MappingsMenu from './MappingsMenu'
import MatchDialog from './MatchDialog'
import { SharedBanner, useSharedStructure } from './SharedStructure'
import CleanPanel from '../Prepare/CleanPanel'
import ChecksPanel, { describeCheck } from '../Prepare/ChecksPanel'
import { FileIcon, UndoIcon } from './icons'
import Mascot from '../Mascot'
import FormScene from '../scene3d/FormScene'
import { OBJECT_FRAME, OBJECT_SLOTS, objectScene } from '../scene3d/objectScene'
import {
  EXCEL_EXTENSIONS,
  concatNodes,
  convertRows,
  fieldsBySource,
  groupNodes,
  includedCount,
  initialShape,
  isSpreadsheetFile,
  mappingData,
  moveNode,
  moveOut,
  renameNode,
  setFieldType,
  setIdentify,
  setIncluded,
  setList,
  sheetView,
  splitConcat,
  typeIssues,
  ungroupNode,
  updateConcat,
} from '../../utils/converter'
import { applySteps, exposedParts } from '../../utils/clean'
import { problemsTable, runChecks } from '../../utils/checks'
import {
  DEFAULT_OUTPUT,
  isStorable,
  parseCell,
  prepOf,
  startWork,
  withCell,
  withHeaderRow,
  withSteps,
  withStructure,
  withTypeProblems,
} from '../../utils/prepare'
import { downloadFitted } from '../../utils/excelExport'
import { readSpreadsheet } from '../../utils/readFile'
import { wrapOutput } from '../../utils/output'
import { useSessionState } from '../../utils/useSessionState'
import { useAppState } from '@/app/app-state'
import './converter.css'
import '../field.css'
import '../field-app.css'

const SAMPLE = {
  fileName: 'customers-sample.xlsx',
  sheets: [{
    name: 'Customers',
    columns: ['id', 'name', 'email', 'street', 'city', 'zip', 'plan', 'joined'].map((name, i) => ({ name, letter: String.fromCharCode(65 + i) })),
    rows: [
      [1, 'Amina Benali', 'amina@atlas.ma', '12 Rue Allal', 'Casablanca', '20250', 'Pro', '2024-01-14'],
      [2, 'Lucas Martin', 'lucas@lyon.fr', '8 Quai Rambaud', 'Lyon', '69002', 'Free', '2024-02-03'],
      [3, 'Sara El Idrissi', 'sara@rabat.ma', '4 Avenue Hassan II', 'Rabat', '10000', 'Team', '2024-02-21'],
      [4, 'Omar Haddad', null, '27 Rue de Fès', 'Tanger', '90000', 'Pro', '2024-03-09'],
      [5, 'Chloé Durand', 'chloe@nantes.fr', '3 Allée Flesselles', 'Nantes', '44000', 'Free', '2024-04-17'],
      [6, 'Youssef Amrani', 'youssef@agadir.ma', '15 Bd Mohammed V', 'Agadir', '80000', 'Team', '2024-05-02'],
    ],
  }],
}

// ------------------------------------------------------------------ empty state

// the first row of the sample, as the JSON object it becomes
const SAMPLE_OBJECT = Object.fromEntries(SAMPLE.sheets[0].columns.map((c, i) => [c.name, SAMPLE.sheets[0].rows[0][i]]))

const OpenFile = ({ onFile, onSample, error, reading }) => {
  const { t } = useTranslation()
  const input = useRef(null)
  const scene = objectScene(SAMPLE_OBJECT, t)
  return (
    <section className="field-open">
      <div className="field-open__intro">
        <h1 className="field-title">{t('converter.empty.title')}</h1>
        <p className="field-text">{t('converter.empty.text')}</p>
        <div className="field-actions field-open__actions">
          <button type="button" className="field-btn" onClick={() => input.current?.click()} disabled={reading}>
            {t('converter.empty.choose')}
          </button>
          <button type="button" className="field-open__sample" onClick={onSample} disabled={reading}>
            {t('converter.empty.sample')}
          </button>
        </div>
        <p className="field-open__formats" dir="ltr">{EXCEL_EXTENSIONS.map((ext) => <span key={ext}>{ext}</span>)}</p>
        {reading && <p className="field-open__status" role="status">{t('converter.empty.reading', { name: reading })}</p>}
        {error && <p className="field-open__error" role="alert">{error}</p>}
      </div>
      <div className="field-open__scene">
        <Mascot pose={error ? 'error' : 'empty'} motion="none" className="field-open__mascot" />
        <FormScene names={OBJECT_SLOTS} labels={scene.labels} fields={scene.fields} focus={null}
          status={error ? 'error' : 'idle'} frame={OBJECT_FRAME} />
      </div>
      <input
        ref={input}
        type="file"
        hidden
        accept={EXCEL_EXTENSIONS.join(',')}
        onChange={(e) => {
          const file = e.target.files?.[0]
          e.target.value = '' // choosing the same file again must work
          if (file) onFile(file)
        }}
      />
    </section>
  )
}

// ------------------------------------------------------------------ page

const Converter = () => {
  const { t } = useTranslation()
  // kept across reloads and page changes (sessionStorage); a file too big for it stays in memory
  const [work, setWork] = useSessionState('converter', null, isStorable)
  const [history, setHistory] = useState([]) // previous versions of the work, the last one last
  const [selected, setSelected] = useState(() => new Set())
  const [view, setView] = useSessionState('converterView', 'json')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [reading, setReading] = useState('')
  const [dragging, setDragging] = useState(false)
  const [applied, setApplied] = useState(null) // report of the last saved structure applied
  const [tool, setTool] = useState(null) // panel open above the sheet: 'clean' | 'checks'
  const [onlyProblems, setOnlyProblems] = useState(false)
  const [matching, setMatching] = useState(false)
  const lastEdit = useRef({ tag: null, at: 0 })
  const reads = useRef(0)
  const dragDepth = useRef(0)
  const { incomingWorkbook, setIncomingWorkbook } = useAppState()
  const shared = useSharedStructure('sheet')
  const { data: sharedData, name: sharedName, markApplied } = shared

  const stored = work?.sheets[work.active]
  const base = useMemo(() => (stored ? sheetView(stored) : null), [stored])
  const { steps, checks } = work ? prepOf(work) : { steps: [], checks: [] }
  const cleaned = useMemo(() => (base ? applySteps(base, steps) : null), [base, steps])
  // the sheet the keys, the checks and the grid work on: the one of the file, cleaned
  const sheet = useMemo(
    () => (base ? { ...base, columns: cleaned.columns, rows: cleaned.rows, rowCount: cleaned.rows.length } : null),
    [base, cleaned]
  )
  const shape = work?.shapes[work.active]
  const emptyCells = work?.emptyCells ?? 'null'
  const output = work?.output ?? DEFAULT_OUTPUT

  const { json, merge } = useMemo(
    () => (sheet && shape ? convertRows(sheet.rows, shape, { emptyCells }) : { json: [], merge: null }),
    [sheet, shape, emptyCells]
  )
  const checked = useMemo(() => (sheet ? runChecks(sheet, checks) : null), [sheet, checks])
  const result = useMemo(
    () => (checked && shape ? withTypeProblems(checked, shape, sheet.rows) : null),
    [checked, shape, sheet]
  )
  // columns a step should hide but that this file calls otherwise: their data is still there
  const notHidden = useMemo(() => {
    if (!cleaned) return []
    const masks = new Set(steps.filter((s) => s.type === 'mask').map((s) => s.id))
    return [...new Set(cleaned.report.filter((r) => masks.has(r.id)).flatMap((r) => r.missing))]
  }, [cleaned, steps])
  const stillShown = useMemo(() => (base ? exposedParts(base.columns, steps) : []), [base, steps])
  const problemRows = useMemo(() => (result ? [...result.badRows].sort((a, b) => a - b) : []), [result])
  const delivered = useMemo(() => wrapOutput(json, output), [json, output])
  const issues = useMemo(
    () => (sheet && shape ? typeIssues((field) => sheet.rows.map((r) => r[field.source]), shape) : new Map()),
    [sheet, shape]
  )
  const fields = useMemo(() => (shape ? fieldsBySource(shape) : new Map()), [shape])
  const hasFields = shape ? includedCount(shape) > 0 : false

  const load = useCallback((fileName, sheets, { sample = false } = {}) => {
    const plain = startWork(fileName, sheets)
    if (sharedData && !sample) {
      // opened from a link: the structure goes on every file; undo gives the plain sheet back
      const { work: next, missing, added } = withStructure(plain, sharedData)
      setWork(next)
      setHistory([plain])
      setApplied({ name: sharedName, missing, added, shared: true, steps: sharedData.options?.steps })
      if (sharedData.options?.steps?.some((s) => s.on)) setTool('clean')
      markApplied()
    } else {
      setWork(plain)
      setHistory([])
      setApplied(null)
    }
    setSelected(new Set())
    setOnlyProblems(false)
    setMatching(false)
    setError('')
    setNotice('')
  }, [setWork, sharedData, sharedName, markApplied])

  const openFile = useCallback((file) => {
    if (!isSpreadsheetFile(file.name)) {
      setError(t('converter.errors.notSpreadsheet', { name: file.name }))
      return
    }
    const read = ++reads.current
    setError('')
    setReading(file.name)
    readSpreadsheet(file)
      // another file was chosen while this one was being read
      .then((sheets) => { if (read === reads.current) setIncomingWorkbook({ fileName: file.name, sheets }) })
      .catch(() => { if (read === reads.current) setError(t('converter.errors.unreadable', { name: file.name })) })
      .finally(() => { if (read === reads.current) setReading('') })
  }, [setIncomingWorkbook, t])

  // a table picked on another site by the browser extension (extension/background.js), as a CSV file.
  // Only scripts of this very page can send this message: other sites and windows are ignored
  useEffect(() => {
    const onMessage = ({ source, origin, data }) => {
      if (source !== window || origin !== window.location.origin || data?.type !== 'xlsx-extension:table') return
      if (typeof data.csv !== 'string' || typeof data.name !== 'string') return
      window.postMessage({ type: 'xlsx-extension:received' }, origin)
      openFile(new File([data.csv], `${data.name.slice(0, 80) || 'table'}.csv`))
    }
    window.addEventListener('message', onMessage)
    return () => window.removeEventListener('message', onMessage)
  }, [openFile])

  // the file read, or a table made by another tool (combine, compare, API to Excel). A shared structure still
  // loading is waited for: it may hide data
  const sharedLoading = shared.status === 'loading'
  useEffect(() => {
    if (!incomingWorkbook || sharedLoading) return
    load(incomingWorkbook.fileName, incomingWorkbook.sheets)
    setIncomingWorkbook(null)
  }, [incomingWorkbook, setIncomingWorkbook, load, sharedLoading])

  // ---- edits (each one can be undone)
  // tag: edits of the same thing in quick succession (typing in an option) are undone together
  const change = useCallback((next, tag = null) => {
    const now = Date.now()
    const together = tag !== null && lastEdit.current.tag === tag && now - lastEdit.current.at < 1500
    lastEdit.current = { tag, at: now }
    if (!together) setHistory((h) => [...h.slice(-49), work])
    setWork(next)
    setNotice('')
  }, [work, setWork])

  const commit = (nodes) => change({ ...work, shapes: { ...work.shapes, [work.active]: nodes } })
  const changeSteps = (next) => {
    const after = withSteps(work, next)
    change(after)
    // the ids of the keys follow their columns: a selection made before would be on other ones
    if (after.shapes[work.active] !== shape) setSelected(new Set())
  }
  const changeChecks = (next) =>
    change({ ...work, prep: { ...work.prep, [work.active]: { ...prepOf(work), checks: next } } })

  const describe = (problem) => (problem.type === 'valueType'
    ? t('converter.tools.notOfType', { type: t(`converter.types.${problem.valueType}`) })
    : describeCheck(t, problem))

  const rawValue = (row, column) => base.rows[cleaned.origins[row]][column]
  const editCell = (row, column, text) => {
    const value = parseCell(text, rawValue(row, column))
    change(withCell(work, cleaned.origins[row], column, value))
  }

  const errorText = (code) => t(`converter.errors.${code}`)

  const actions = {
    rename: (id, key) => {
      const r = renameNode(shape, id, key)
      if (r.error) return errorText(r.error)
      commit(r.nodes)
      return null
    },
    group: (ids, key, options) => {
      const r = groupNodes(shape, ids, key, options)
      if (r.error) return errorText(r.error)
      commit(r.nodes)
      return null
    },
    ungroup: (id) => {
      const r = ungroupNode(shape, id)
      if (r.error) setNotice(errorText(r.error))
      else commit(r.nodes)
    },
    moveOut: (id) => {
      const r = moveOut(shape, id)
      if (r.error) setNotice(errorText(r.error))
      else commit(r.nodes)
    },
    move: (id, step) => {
      const r = moveNode(shape, id, step)
      if (r.nodes !== shape) commit(r.nodes)
    },
    setList: (id, list) => {
      const r = setList(shape, id, list)
      if (r.error) setNotice(errorText(r.error))
      else commit(r.nodes)
    },
    setIdentify: (id, identify) => {
      const r = setIdentify(shape, id, identify)
      if (r.error) setNotice(errorText(r.error))
      else commit(r.nodes)
    },
    setInclude: (ids, include) => commit(setIncluded(shape, ids, include)),
    setType: (id, type) => {
      const r = setFieldType(shape, id, type)
      if (!r.error) commit(r.nodes)
    },
    concat: (ids, options) => {
      const r = concatNodes(shape, ids, options)
      if (r.error) return errorText(r.error)
      commit(r.nodes)
      return null
    },
    updateConcat: (id, options) => {
      const r = updateConcat(shape, id, options)
      if (r.error) return errorText(r.error)
      commit(r.nodes)
      return null
    },
    split: (id) => {
      const r = splitConcat(shape, id)
      if (r.error) setNotice(errorText(r.error))
      else commit(r.nodes)
    },
  }

  const undo = useCallback(() => {
    const last = history[history.length - 1]
    if (!last) return
    setWork(last)
    lastEdit.current = { tag: null, at: 0 }
    setHistory(history.slice(0, -1))
    setSelected(new Set())
  }, [history, setWork])

  const reset = () => {
    if (!window.confirm(t('converter.file.resetConfirm'))) return
    commit(initialShape(sheet.columns))
    setSelected(new Set())
  }

  // Ctrl+Z / Cmd+Z, unless the focus is in a text field
  useEffect(() => {
    const onKey = (e) => {
      if (!(e.ctrlKey || e.metaKey) || e.key.toLowerCase() !== 'z' || e.shiftKey) return
      if (e.target.closest?.('input, textarea, select, [contenteditable]')) return
      e.preventDefault()
      undo()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [undo])

  const changeHeaderRow = (row) => {
    change(withHeaderRow(work, row))
    setSelected(new Set())
  }

  const applySaved = (data, name, fromLink = false) => {
    const { work: next, missing, added } = withStructure(work, data)
    change(next)
    setSelected(new Set())
    setApplied({ name, missing, added, shared: fromLink, steps: data.options?.steps })
    if (fromLink) {
      markApplied()
      if (data.options?.steps?.some((s) => s.on)) setTool('clean')
    }
  }

  const applyMatch = ({ nodes, output: root, checks: wanted }) => {
    change({
      ...work,
      shapes: { ...work.shapes, [work.active]: nodes },
      output: { ...output, ...root },
      prep: { ...work.prep, [work.active]: { ...prepOf(work), checks: [...checks, ...wanted.filter((w) => !checks.some((c) => c.type === w.type && c.column === w.column))] } },
    })
    setSelected(new Set())
    setMatching(false)
  }

  const downloadProblems = () => {
    setError('')
    try {
      const cut = downloadFitted(
        [{ name: sheet.name, ...problemsTable(sheet, result, describe, t('checks.problemsColumn')) }],
        `${baseName(work.fileName)}-${t('checks.fileSuffix')}.xlsx`
      )
      if (cut > 0) setError(t('excelFile.cut', { count: cut }))
    } catch {
      setError(t('excelFile.failed'))
    }
  }

  const changeSheet = (i) => {
    setWork((w) => ({ ...w, active: i }))
    setSelected(new Set())
    setOnlyProblems(false)
    setNotice('')
  }

  const toggle = (id) => setSelected((prev) => {
    const next = new Set(prev)
    next.has(id) ? next.delete(id) : next.add(id)
    return next
  })

  // ---- drop a file anywhere on the page
  const dropHandlers = {
    onDragEnter: (e) => {
      if (!e.dataTransfer.types.includes('Files')) return
      dragDepth.current++
      setDragging(true)
    },
    onDragLeave: () => {
      dragDepth.current = Math.max(0, dragDepth.current - 1)
      if (dragDepth.current === 0) setDragging(false)
    },
    onDragOver: (e) => e.preventDefault(),
    onDrop: (e) => {
      e.preventDefault()
      dragDepth.current = 0
      setDragging(false)
      const files = e.dataTransfer.files
      if (files.length === 0) return
      if (files.length > 1) { setError(t('converter.errors.oneFile')); return }
      openFile(files[0])
    },
  }

  const fileInput = useRef(null)

  return (
    <main className={`field cv cv--field${dragging ? ' is-dragging' : ''}`} {...dropHandlers}>
      {dragging && <div className="cv-dropveil" aria-hidden="true"><span>{t('converter.empty.dropHere')}</span></div>}

      {(!work || shared.pending || shared.status === 'error') && (
        <SharedBanner shared={shared} onApply={work ? () => applySaved(shared.data, shared.name, true) : undefined} />
      )}

      {!work
        ? <OpenFile onFile={openFile} onSample={() => load(SAMPLE.fileName, SAMPLE.sheets, { sample: true })} error={error} reading={reading} />
        : <>
          <header className="cv-bar">
            <div className="cv-file">
              <span className="cv-file__icon"><FileIcon /></span>
              <div className="cv-file__text">
                <h1 className="cv-file__name" dir="auto">{work.fileName}</h1>
                <p className="cv-file__meta">
                  {t('converter.file.rows', { count: sheet.rowCount })}, {t('converter.file.columns', { count: sheet.columns.length })}
                </p>
              </div>
              <button type="button" className="cv-link" onClick={() => fileInput.current?.click()}>
                {t('converter.file.replace')}
              </button>
              <input ref={fileInput} type="file" hidden accept={EXCEL_EXTENSIONS.join(',')}
                onChange={(e) => {
                  const file = e.target.files?.[0]
                  e.target.value = ''
                  if (file) openFile(file)
                }} />
            </div>

            <div className="cv-bar__edit">
              <button type="button" className="cv-btn cv-btn--quiet" onClick={undo} disabled={history.length === 0} title={t('converter.file.undoTitle')}>
                <UndoIcon />{t('converter.file.undo')}
              </button>
              <button type="button" className="cv-btn cv-btn--quiet" onClick={reset} disabled={sheet.columns.length === 0}>
                {t('converter.file.reset')}
              </button>
              <MappingsMenu
                kind="sheet"
                defaultName={work.fileName.replace(/\.[^.]+$/, '')}
                disabled={sheet.columns.length === 0}
                getData={() => mappingData(shape, sheet.columns, { emptyCells, output, steps, checks })}
                onApply={applySaved}
              />
            </div>

            <Actions json={delivered} items={json} fileName={work.fileName} disabled={!hasFields || json.length === 0} />
          </header>

          {applied && (
            <div className="cv-banner cv-banner--ok" role="status">
              <span>
                {t('mappings.applied', { name: applied.name })}
                {applied.shared && applied.steps?.some((s) => s.on) && (
                  <strong> {t('converter.tools.stepsFromLink', {
                    names: [...new Set(applied.steps.filter((s) => s.on).map((s) => t(`clean.types.${s.type}.title`)))].join(', '),
                  })}</strong>
                )}
                {applied.missing.length > 0 && <> {t('mappings.missing', { count: applied.missing.length, names: applied.missing.join(', ') })}</>}
                {applied.added.length > 0 && <> {t('mappings.added', { count: applied.added.length, names: applied.added.join(', ') })}</>}
              </span>
              <span className="sh-banner__actions">
                {applied.shared && shared.status === 'ready' && (
                  <button type="button" className="cv-link" onClick={() => { shared.dismiss(); setApplied(null) }}>{t('share.stopApplying')}</button>
                )}
                <button type="button" className="cv-link" onClick={() => setApplied(null)}>{t('mappings.dismiss')}</button>
              </span>
            </div>
          )}

          {notHidden.length > 0 && (
            <p className="cv-banner cv-banner--error" role="alert">
              {t('converter.tools.notHidden', { count: notHidden.length, names: notHidden.join(', ') })}
            </p>
          )}

          {stillShown.length > 0 && (
            <p className="cv-banner cv-banner--error" role="alert">
              {t('converter.tools.partsShown', { count: stillShown.length, names: stillShown.join(', ') })}
            </p>
          )}

          {(error || reading) && (
            <p className={error ? 'cv-banner cv-banner--error' : 'cv-banner'} role={error ? 'alert' : 'status'}>
              {error || t('converter.empty.reading', { name: reading })}
            </p>
          )}

          {sheet.columns.length > 0 && (
            <div className="cv-tools" role="group" aria-label={t('converter.tools.label')}>
              <button type="button" className="cv-btn" aria-expanded={tool === 'clean'} onClick={() => setTool(tool === 'clean' ? null : 'clean')}>
                {t('converter.tools.clean')}
                {steps.length > 0 && <span className="cv-tools__count">{steps.length}</span>}
              </button>
              <button type="button" className="cv-btn" aria-expanded={tool === 'checks'} onClick={() => setTool(tool === 'checks' ? null : 'checks')}>
                {t('converter.tools.checks')}
                {problemRows.length > 0 && (
                  <span className="cv-tools__count is-problem">{t('converter.tools.problemRows', { count: problemRows.length })}</span>
                )}
              </button>
              <button type="button" className="cv-btn" onClick={() => setMatching(true)}>{t('match.open')}</button>
              <p className="cv-tools__hint">{t('converter.tools.editHint')}</p>
            </div>
          )}
          {sheet.columns.length > 0 && tool === 'clean' && (
            <CleanPanel columns={sheet.columns} baseColumns={base.columns} steps={steps} report={cleaned.report} onChange={changeSteps} />
          )}
          {sheet.columns.length > 0 && tool === 'checks' && (
            <ChecksPanel columns={sheet.columns} rows={sheet.rows} checks={checks} result={result} onChange={changeChecks}
              onlyProblems={onlyProblems} onOnlyProblems={setOnlyProblems} onDownload={downloadProblems} />
          )}
          {matching && <MatchDialog table={sheet} onApply={applyMatch} onClose={() => setMatching(false)} />}

          {sheet.columns.length === 0
            ? <>
              <p className="cv-banner">{t('converter.errors.emptySheet')}</p>
              <Sheet sheet={sheet} fields={fields} selected={selected} onToggle={toggle}
                sheets={work.sheets} active={work.active} onSheetChange={changeSheet}
                headerRows={stored.matrix?.length ?? 0} onHeaderRowChange={changeHeaderRow} />
            </>
            : <div className="cv-work">
              <Sheet sheet={sheet} fields={fields} selected={selected} onToggle={toggle}
                sheets={work.sheets} active={work.active} onSheetChange={changeSheet}
                headerRows={stored.matrix?.length ?? 0} onHeaderRowChange={changeHeaderRow}
                origins={cleaned.origins} issues={result?.issues} describe={describe} shown={onlyProblems ? problemRows : null}
                editableColumns={base.columns.length} rawValue={rawValue} onEdit={editCell} />

              <div className="cv-lower">
                <div className="cv-lower__keys">
                  {notice && <p className="cv-banner cv-banner--error" role="alert">{notice}</p>}
                  <KeysPanel shape={shape} selected={selected} setSelected={setSelected} actions={actions} issues={issues} mergeInfo={merge}
                    sample={(parts) => sheet.rows.slice(0, 3).map((row) => parts.map((p) => row[p.source]))}
                    sourceInfo={(node) => node.kind === 'field' && {
                      label: sheet.columns[node.source]?.letter,
                      title: t('converter.keys.column', { letter: sheet.columns[node.source]?.letter }),
                    }} />
                </div>
                <Preview
                  json={json}
                  emptyCells={emptyCells}
                  setEmptyCells={(v) => change({ ...work, emptyCells: v }, 'emptyCells')}
                  output={output}
                  setOutput={(o) => change({ ...work, output: o }, 'output')}
                  delivered={delivered}
                  tableName={sheet.name}
                  view={view}
                  setView={setView}
                  hasFields={hasFields}
                />
              </div>
            </div>}
        </>}
    </main>
  )
}

export default Converter
