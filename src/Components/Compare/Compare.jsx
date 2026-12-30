"use client";

import React, { useId, useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { useTranslation } from 'react-i18next'
import { useAppState } from '@/app/app-state'
import TableSource, { sourceTable } from '../TableSource/TableSource'
import { baseName } from '../Converter/Actions'
import { DownloadIcon } from '../Converter/icons'
import DiffTable from './DiffTable'
import { SAMPLE } from './sample'
import { changedTable, changesTable, compareTables, pairColumns, rowsTable, suggestKey, uncertainTable } from '../../utils/compare'
import { downloadFitted } from '../../utils/excelExport'
import { tableToSheet } from '../../utils/table'
import '../Converter/converter.css'
import '../field.css'
import '../field-app.css'
import './compare.css'

const KINDS = ['added', 'removed', 'changed']

const ColumnChecks = ({ names, checked, onToggle }) => (
  <div className="cmp-columns">
    {names.map((name) => (
      <label key={name} className="cmp-option">
        <input type="checkbox" className="cv-check" checked={checked.has(name)} onChange={() => onToggle(name)} />
        <span dir="auto">{name}</span>
      </label>
    ))}
  </div>
)

/** What the key could not identify for sure, and what is done with these rows. */
const KeyReport = ({ result }) => {
  const { t } = useTranslation()
  const { duplicates, blankKeys } = result
  const repeated = duplicates.before.length + duplicates.after.length
  const blank = blankKeys.before.length + blankKeys.after.length
  if (repeated + blank === 0) return <p className="cmp-ok" role="status">{t('compare.key.unique')}</p>
  return (
    <div className="cmp-warning" role="status">
      {duplicates.before.length > 0 && <p>{t('compare.key.duplicatesBefore', { count: duplicates.before.length })}</p>}
      {duplicates.after.length > 0 && <p>{t('compare.key.duplicatesAfter', { count: duplicates.after.length })}</p>}
      {repeated > 0 && <p>{t('compare.key.duplicatesRule')}</p>}
      {blankKeys.before.length > 0 && <p>{t('compare.key.blankBefore', { count: blankKeys.before.length })}</p>}
      {blankKeys.after.length > 0 && <p>{t('compare.key.blankAfter', { count: blankKeys.after.length })}</p>}
      {blank > 0 && <p>{t('compare.key.blankRule')}</p>}
    </div>
  )
}

const Result = ({ result, before, after, keys, ignored, fileName }) => {
  const { t } = useTranslation()
  const id = useId()
  const router = useRouter()
  const { setIncomingWorkbook } = useAppState()
  const [chosen, setChosen] = useState(null)
  const [warning, setWarning] = useState('')
  // until a tab is chosen, the first one that holds rows
  const kind = chosen ?? KINDS.find((k) => result[k].length > 0) ?? 'added'
  const total = result.added.length + result.removed.length + result.changed.length
  const toSend = result.added.length + result.changed.length
  const sameColumns = result.columnsAdded.length + result.columnsRemoved.length === 0

  const labels = {
    added: t('compare.result.added'),
    removed: t('compare.result.removed'),
    changed: t('compare.result.changed'),
  }

  const onTabKey = (e) => {
    const forward = document.documentElement.dir === 'rtl' ? 'ArrowLeft' : 'ArrowRight'
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return
    e.preventDefault()
    const next = KINDS[(KINDS.indexOf(kind) + (e.key === forward ? 1 : -1) + KINDS.length) % KINDS.length]
    setChosen(next)
    document.getElementById(`${id}-${next}`)?.focus()
  }

  const download = () => {
    const tables = [
      { name: labels.added, ...rowsTable(after, result.added) },
      { name: labels.removed, ...rowsTable(before, result.removed) },
      {
        name: labels.changed,
        ...changedTable(result, before, after, {
          keys,
          labels: {
            changed: t('compare.excel.changedColumns'),
            before: (name) => t('compare.excel.before', { name }),
            after: (name) => t('compare.excel.after', { name }),
          },
        }),
      },
    ]
    const uncertain = uncertainTable(result, before, after, {
      file: t('compare.excel.file'),
      reason: t('compare.excel.reason'),
      before: t('compare.before'),
      after: t('compare.after'),
      duplicate: t('compare.table.duplicateKey'),
      blank: t('compare.table.blankKey'),
    })
    if (uncertain.rows.length > 0) tables.push({ name: t('compare.table.check'), ...uncertain })
    setWarning('')
    try {
      const cut = downloadFitted(tables, `${baseName(fileName)}-changes.xlsx`)
      if (cut > 0) setWarning(t('excelFile.cut', { count: cut }))
    } catch {
      setWarning(t('excelFile.failed'))
    }
  }

  const openInJson = () => {
    const table = changesTable(result, before, after, { include: ['added', 'changed'] })
    setIncomingWorkbook({ fileName: `${baseName(fileName)}-changes.xlsx`, sheets: [tableToSheet(table, 'changes')] })
    router.push('/excel-to-json')
  }

  return (
    <>
      {!sameColumns && (
        <div className="cv-banner" role="status">
          {result.columnsAdded.length > 0 && (
            <p dir="auto">{t('compare.result.columnsAdded', { count: result.columnsAdded.length, names: result.columnsAdded.join(', ') })}</p>
          )}
          {result.columnsRemoved.length > 0 && (
            <p dir="auto">{t('compare.result.columnsRemoved', { count: result.columnsRemoved.length, names: result.columnsRemoved.join(', ') })}</p>
          )}
        </div>
      )}
      {total === 0
        ? <div className="cv-banner cv-banner--ok" role="status">
          <p>
            <strong>{sameColumns && ignored === 0 ? t('compare.result.identical') : t('compare.result.sameRows')}</strong>{' '}
            {t('compare.result.unchanged', { count: result.unchanged })}
          </p>
        </div>
        : <section className="cv-panel" aria-label={t('compare.result.title')}>
          <header className="cv-panel__head">
            <div className="cv-views" role="tablist" aria-label={t('compare.result.title')} onKeyDown={onTabKey}>
              {KINDS.map((k) => (
                <button key={k} id={`${id}-${k}`} type="button" role="tab" className="cv-views__tab"
                  aria-selected={kind === k} aria-controls={`${id}-panel`} tabIndex={kind === k ? 0 : -1} onClick={() => setChosen(k)}>
                  {labels[k]} <span className="cmp-count">{result[k].length}</span>
                </button>
              ))}
            </div>
            <p className="cmp-unchanged" role="status">{t('compare.result.unchanged', { count: result.unchanged })}</p>
          </header>
          <div className="cmp-actions">
            <button type="button" className="cv-btn cv-btn--primary" onClick={download}>
              <DownloadIcon />{t('compare.actions.download')}
            </button>
            <button type="button" className="cv-btn" onClick={openInJson} disabled={toSend === 0} aria-describedby={`${id}-send`}>
              {t('compare.actions.openJson')}
            </button>
            <span id={`${id}-send`} className="cmp-hint">{t('compare.actions.openJsonHint', { count: toSend })}</span>
          </div>
          {warning && <p className="cv-banner cv-banner--error" role="alert">{warning}</p>}
          <div id={`${id}-panel`} role="tabpanel" aria-labelledby={`${id}-${kind}`}>
            <DiffTable key={kind} kind={kind} result={result} before={before} after={after} keys={keys} />
          </div>
        </section>}
    </>
  )
}

/** Both files are open: how to compare them, then the result. */
const Comparison = ({ before, after, options, setOptions, fileName }) => {
  const { t } = useTranslation()
  const { keys: chosenKeys, ignored: chosenIgnored, ignoreCase } = options

  const names = useMemo(() => pairColumns(before, after).shared.map((p) => after.columns[p.after].name), [before, after])
  const suggested = useMemo(() => suggestKey(before, after), [before, after])

  // a choice made for other files is kept as long as these columns still exist
  const { keys, ignored } = useMemo(() => {
    const known = new Set(names)
    const keys = chosenKeys && chosenKeys.every((name) => known.has(name)) ? chosenKeys : suggested
    const isKey = new Set(keys)
    return { keys, ignored: chosenIgnored.filter((name) => known.has(name) && !isKey.has(name)) }
  }, [names, suggested, chosenKeys, chosenIgnored])

  const result = useMemo(() => {
    if (keys.length === 0) return null
    const skipped = new Set(ignored)
    return compareTables(before, after, { keys, columns: names.filter((name) => !skipped.has(name)), ignoreCase })
  }, [before, after, names, keys, ignored, ignoreCase])

  const toggle = (list, name) => (list.includes(name) ? list.filter((n) => n !== name) : [...list, name])

  if (names.length === 0) return <p className="cv-banner cv-banner--error" role="alert">{t('compare.noSharedColumn')}</p>

  const keySet = new Set(keys)
  const others = names.filter((name) => !keySet.has(name))

  return (
    <>
      <section className="cv-panel cmp-setup" aria-label={t('compare.options.title')}>
        <fieldset className="cmp-field">
          <legend>{t('compare.key.legend')}</legend>
          <p className="cmp-hint">{t('compare.key.hint')}</p>
          <ColumnChecks names={names} checked={keySet} onToggle={(name) => setOptions({ ...options, keys: toggle(keys, name) })} />
          {result
            ? <KeyReport result={result} />
            : <p className="cv-field-error" role="alert">{suggested.length === 0 && !chosenKeys ? t('compare.key.notFound') : t('compare.key.required')}</p>}
        </fieldset>
        <div className="cmp-field">
          <label className="cmp-option">
            <input type="checkbox" className="cv-check" checked={ignoreCase}
              onChange={(e) => setOptions({ ...options, ignoreCase: e.target.checked })} />
            <span>{t('compare.options.ignoreCase')}</span>
          </label>
          {others.length > 0 && (
            <details className="cmp-ignore">
              <summary>
                {t('compare.options.ignoreColumns')}
                {ignored.length > 0 && <> <span className="cmp-count">{ignored.length}</span></>}
              </summary>
              <fieldset>
                <legend className="visually-hidden">{t('compare.options.ignoreColumns')}</legend>
                <p className="cmp-hint">{t('compare.options.ignoreColumnsHint')}</p>
                <ColumnChecks names={others} checked={new Set(ignored)}
                  onToggle={(name) => setOptions({ ...options, ignored: toggle(ignored, name) })} />
              </fieldset>
            </details>
          )}
          <p className="cmp-hint">{t('compare.options.rules')}</p>
        </div>
      </section>
      {result && <Result result={result} before={before} after={after} keys={keys} ignored={ignored.length} fileName={fileName} />}
    </>
  )
}

const DEFAULT_OPTIONS = { keys: null, ignored: [], ignoreCase: false }

/** Compares two versions of a file. The files stay in memory: nothing is sent, nothing is stored. */
const Compare = () => {
  const { t } = useTranslation()
  const [files, setFiles] = useState({ before: null, after: null })
  const [options, setOptions] = useState(DEFAULT_OPTIONS) // keys: null = the suggested ones
  const before = useMemo(() => sourceTable(files.before), [files.before])
  const after = useMemo(() => sourceTable(files.after), [files.after])

  const swap = () => {
    // the options hold the names of "after": take those of the columns they were paired with
    if (before && after) {
      const nameInBefore = new Map(pairColumns(before, after).shared.map((p) => [after.columns[p.after].name, before.columns[p.before].name]))
      const rename = (names) => names.map((name) => nameInBefore.get(name)).filter((name) => name !== undefined)
      setOptions((o) => ({ ...o, keys: o.keys && rename(o.keys), ignored: rename(o.ignored) }))
    }
    setFiles({ before: files.after, after: files.before })
  }

  return (
    // a file dropped beside the two cards must not replace the page
    <main className="field cv cv--field cmp" onDragOver={(e) => e.preventDefault()} onDrop={(e) => e.preventDefault()}>
      <header className="cmp-head">
        <h1 className="field-title cmp-title">{t('compare.title')}</h1>
        <p className="field-text">{t('compare.text')}</p>
        {!files.before && !files.after && (
          <button type="button" className="field-open__sample" onClick={() => { setFiles(SAMPLE); setOptions(DEFAULT_OPTIONS) }}>
            {t('compare.sample')}
          </button>
        )}
      </header>
      <div className="cmp-files">
        <TableSource label={t('compare.before')} value={files.before} onChange={(before) => setFiles((f) => ({ ...f, before }))} />
        <button type="button" className="cv-btn cmp-swap" onClick={swap} disabled={!files.before && !files.after}>
          <svg width="18" height="18" viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="1.75"
            strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M3 6h12M12 3l3 3-3 3M15 12H3M6 9l-3 3 3 3" />
          </svg>
          {t('compare.swap')}
        </button>
        <TableSource label={t('compare.after')} value={files.after} onChange={(after) => setFiles((f) => ({ ...f, after }))} />
      </div>
      {before && after
        ? <Comparison before={before} after={after} options={options} setOptions={setOptions} fileName={files.after.fileName} />
        : (before || after) && <p className="cv-banner" role="status">{t('compare.missingFile')}</p>}
    </main>
  )
}

export default Compare
