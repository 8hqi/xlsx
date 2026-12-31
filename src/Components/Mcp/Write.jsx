"use client";

import React, { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { buildTables, listPaths } from '../../utils/dbMapping'
import { sqlScript } from '../../utils/dbTargets'
import { parseSqlSchema } from '../../utils/sqlParser'
import { allowWriting, loadSqlite, openFile, readAgain, saveBytes } from '../../utils/pickFile'
import { readSqlite, writeSqlite } from '../../utils/sqliteFile'
import { newPdfFile } from '../../utils/pdfFile'
import { newTableFile, readStructure, readTableFile, writeTableFile } from '../../utils/tableFile'
import { fileColumns } from '../../utils/mcp/writePlan'
import { autoTable, cleanTable, structureData, structureProblem, tableFor, takeSources } from '../../utils/structure'
import { TableEditor } from '../DbLoad/DbLoad'
import { download } from '../Converter/Actions'
import MappingsMenu from '../Converter/MappingsMenu'
import { SharedBanner } from '../Converter/SharedStructure'
import { FILE_ACCEPT, ONLINE_KINDS, useFileInput } from './Destination'
import OnlineWrite from './OnlineWrite'
import Preview from './Preview'
import { usePlan } from './usePlan'

const PREVIEW_LINES = 40
const LIKE_ACCEPT = {
  ...FILE_ACCEPT,
  'application/vnd.ms-excel': ['.xls'],
  'application/vnd.oasis.opendocument.spreadsheet': ['.ods'],
  'application/sql': ['.sql'],
  'application/vnd.sqlite3': ['.sqlite', '.sqlite3', '.db', '.db3'],
}

/** The columns that are already there and can't change, or null: { id, name, columns, keys } */
function fixedColumns({ kind, file, db, online }) {
  if (ONLINE_KINDS.includes(kind)) return online?.columns?.length ? { id: `o${online.id}`, name: online.name, columns: online.columns, keys: Boolean(online.keys) } : null
  if (kind === 'file' && file && !file.isNew && file.info.columns.length) return { id: `f${file.id}`, name: file.name, columns: file.info.columns.map((c) => ({ ...c, key: /^_?id$/i.test(c.name) })) }
  const table = kind === 'sqlite' ? db?.tables.find((tb) => tb.name === db.table) : null
  return table ? { id: `d${db.id}|${table.name}`, name: table.name, columns: table.columns, keys: true } : null
}

/** Columns of a file taken as a model. */
async function columnsLike({ name, bytes }) {
  if (/\.sql$/i.test(name)) {
    const { schema } = parseSqlSchema(new TextDecoder().decode(bytes))
    const [table] = schema.tables
    if (!table) throw Object.assign(new Error(), { code: 'noColumns' })
    return { name: table.name, columns: table.columns.map((c) => ({ name: c.name, type: c.type, key: c.pk })) }
  }
  if (/\.(sqlite3?|db3?)$/i.test(name)) {
    const [table] = readSqlite(await loadSqlite(), bytes)
    if (!table) throw Object.assign(new Error(), { code: 'noColumns' })
    return { name: table.name, columns: table.columns }
  }
  const { columns } = readStructure(name, bytes)
  if (!columns.length) throw Object.assign(new Error(), { code: 'noColumns' })
  return { columns, guessed: true }
}

function sameBytes(a, b) {
  if (a === b) return true
  if (a.length !== b.length) return false
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false
  return true
}

/**
 * The structure and the writing. runId changes with the data that is read: a structure made for other data is not kept.
 * value: the destination (Destination.jsx)
 * preset: a structure to start from, applied each time it changes; onTable(table) tells the one on screen
 * partial: the reading stopped at its limit, there are more rows
 */
const Write = ({ items, runId, baseName, value, shared, disabled, preset, onTable, partial }) => {
  const { t } = useTranslation()
  const [custom, setCustom] = useState(null) // { key, table }: what the user changed, for that data and those columns
  const [said, setSaid] = useState(null) // { about, done } | { about, error } | { about, undone: true }
  const [likeError, setLikeError] = useState(null)
  const [writing, setWriting] = useState(false)
  const [copied, setCopied] = useState(false)
  const [latest, setLatest] = useState(null) // { from, bytes }: the content of the file chosen with `from`, when it changed since
  const [agreed, setAgreed] = useState(null) // { items, target }: a part of the rows may take the place of everything there
  const [input, ask] = useFileInput()
  const { kind, file, db, online, fileMode, dbMode } = value
  const isOnline = ONLINE_KINDS.includes(kind)

  const fixed = useMemo(() => fixedColumns({ kind, file, db, online }), [kind, file, db, online])
  const key = `${runId}|${fixed?.id ?? 'free'}`
  const proposed = useMemo(() => (fixed ? tableFor(fixed.columns, items, fixed.name, { guessed: !fixed.keys }) : autoTable(items, baseName)), [fixed, items, baseName])
  const table = custom?.key === key ? custom.table : proposed
  const setTable = (next) => setCustom({ key, table: next })

  const lists = useMemo(() => listPaths(items), [items])
  // typing a name stays quick with many rows
  const deferred = useDeferredValue(table)
  // the values don't depend on the names: they are not made again at each letter typed
  const recipe = JSON.stringify([deferred.rowsFrom, deferred.columns.map((c) => [c.type, c.source])])
  const values = useMemo(() => buildTables(items, { tables: [{ ...deferred, columns: deferred.columns.map((c, i) => ({ ...c, name: String(i) })) }] })[0],
    [items, recipe]) // eslint-disable-line react-hooks/exhaustive-deps
  const built = useMemo(() => ({ table: deferred, rows: values.rows, issues: new Map([...values.issues].map(([i, n]) => [deferred.columns[i].name, n])) }), [deferred, values])

  const applySaved = (data) => {
    const saved = cleanTable(data)
    if (!saved) return
    if (!fixed) { setTable(saved); return }
    const next = takeSources(table, saved)
    // in a file, nothing but the user says which columns are the key
    setTable(fixed.keys ? next : { ...next, columns: next.columns.map((c) => ({ ...c, key: saved.columns.find((s) => s.name === c.name)?.key ?? c.key })) })
  }
  // a shared structure is used for the first data that is read
  const applyShared = () => { applySaved(shared.data); shared.markApplied() }
  const waiting = useRef(applyShared)
  waiting.current = applyShared
  useEffect(() => { if (shared.status === 'ready' && shared.pending) waiting.current() }, [shared.status, shared.pending])

  const usePreset = useRef(applySaved)
  usePreset.current = applySaved
  useEffect(() => { if (preset) usePreset.current(preset) }, [preset])
  useEffect(() => { onTable?.(table) }, [table, onTable])

  // what was said about other choices is not shown
  const about = [items, table, value]
  const status = said?.about.every((v, i) => v === about[i]) ? said : null
  const setStatus = (next) => setSaid(next && { about, ...next })

  const imitate = async () => {
    setLikeError(null)
    try {
      const picked = await openFile(LIKE_ACCEPT, () => ask(LIKE_ACCEPT))
      if (!picked) return
      const like = await columnsLike(picked)
      setTable(tableFor(like.columns, items, like.name ?? table.name, like))
    } catch (e) {
      setLikeError(e.code ?? 'unreadable')
    }
  }

  const target = kind === 'file' ? file : kind === 'sqlite' ? db : isOnline ? online : null
  const creates = kind === 'sqlite' && !fixed
  const mode = kind === 'file' ? (fixed ? fileMode : 'append') : creates ? 'insert' : dbMode
  const replaces = kind === 'file' ? Boolean(fixed) && mode === 'replace' : isOnline && Boolean(online) && !online.isNew && online.mode === 'replace'
  const isAgreed = agreed?.items === items && agreed.target === target
  const asks = Boolean(partial) && replaces
  const needsKey = !['append', 'replace', 'insert'].includes(mode)
  const problem = kind !== 'script' && !target
    ? { code: 'noTarget' }
    : structureProblem(table)
      ?? (kind !== 'file' && !table.name.trim() ? { code: 'tableName' } : null)
      ?? (table.columns.every((c) => c.source.kind === 'none') ? { code: 'noSource' } : null)
      ?? (needsKey && !table.columns.some((c) => c.key && c.source.kind !== 'none') ? { code: 'noKey' } : null)
  const missing = kind === 'sqlite' && fixed
    ? fixed.columns.filter((c) => c.required && table.columns.find((x) => x.name === c.name)?.source.kind === 'none').map((c) => c.name)
    : []

  const bytes = latest?.from === target?.bytes ? latest?.bytes : target?.bytes
  const state = usePlan({
    off: !['file', 'sqlite'].includes(kind) || !target || Boolean(problem) || Boolean(status?.done) || writing,
    kind, target, bytes, table: deferred, rows: built.rows, mode, create: creates,
  })
  const write = async () => {
    const plan = !state.busy && deferred === table ? state.plan : null
    setWriting(true)
    setStatus(null)
    try {
      // first: the browser only asks right after the click
      await allowWriting(target)
      const { rows } = buildTables(items, { tables: [table] })[0]
      const before = target.isNew ? new Uint8Array() : await readAgain(target)
      // what the user saw was about another content
      if (!target.isNew && !sameBytes(before, bytes)) {
        setLatest({ from: target.bytes, bytes: before })
        throw Object.assign(new Error(), { code: 'stale' })
      }
      let done
      if (kind === 'sqlite') {
        done = writeSqlite(await loadSqlite(), before, { table, rows, mode, create: creates })
      } else if (target.isNew) {
        const content = { name: baseName, columns: table.columns, rows }
        done = { ...(target.format === 'pdf' ? await newPdfFile(content) : newTableFile(target.format, content)), added: rows.length }
      } else {
        const now = readTableFile(target.name, before, { sheet: target.info.sheet })
        if (now.sheet !== target.info.sheet) throw Object.assign(new Error(), { code: 'changed' })
        done = writeTableFile({ bytes: before, file: now, rows, mode, columns: fileColumns(table) })
      }
      await saveBytes(target, done.bytes)
      if (target.handle && !target.isNew) setLatest({ from: target.bytes, bytes: done.bytes })
      // SQLite counts as updated the rows written again with the same values
      if (kind === 'sqlite' && plan && done.updated) done = { ...done, updated: plan.changed, same: plan.unchanged }
      setStatus({ done: { left: 0, updated: 0, removed: 0, cut: 0, unknown: 0, ...done }, before: target.handle && !target.isNew ? before : null })
    } catch (e) {
      setStatus({ error: { code: typeof e.code === 'string' ? e.code : 'failed', message: e.code === 'sql' ? e.message : '', row: e.row } })
    } finally {
      setWriting(false)
    }
  }
  const undo = async () => {
    const { before, done } = status
    try {
      await allowWriting(target)
      // someone may have worked on the file since
      if (!sameBytes(await readAgain(target), done.bytes)) throw Object.assign(new Error(), { code: 'changedSince' })
      await saveBytes(target, before)
      setLatest({ from: target.bytes, bytes: before })
      setStatus({ undone: true })
    } catch (e) {
      setStatus({ ...status, undoError: e.code ?? 'failed' })
    }
  }

  const script = useMemo(() => (kind === 'script' && !problem ? sqlScript([built], value.target, { createTables: value.createTables, mode: dbMode }) : ''),
    [kind, problem?.code, built, value.target, value.createTables, dbMode]) // eslint-disable-line react-hooks/exhaustive-deps
  const lines = script.split('\n')
  const action = kind === 'sqlite' ? (creates ? 'create' : mode) : target?.isNew ? 'newFile' : mode

  return (
    <>
      <section className="db-step" aria-labelledby="mc-step-4">
        <div className="db-step__bar">
          <h2 className="db-step__title" id="mc-step-4"><span className="db-step__n">3</span>{t('mcp.steps.structure')}</h2>
          <div className="db-step__tools">
            {!fixed && <button type="button" className="cv-btn cv-btn--small" disabled={disabled} onClick={imitate}>{t('mcp.structure.like')}</button>}
            {custom?.key === key && (
              <button type="button" className="cv-btn cv-btn--small cv-btn--quiet" onClick={() => setCustom(null)}>{t('mcp.structure.reset')}</button>
            )}
            <MappingsMenu kind="table" className="cv-btn cv-btn--small" defaultName={table.name} getData={() => structureData(table)} onApply={applySaved} disabled={table.columns.length === 0} />
          </div>
        </div>
        {input}
        <SharedBanner shared={shared} onApply={applyShared} readyText={t('mcp.sharedReady', { name: shared.name })} />
        <p className="db-step__text">{fixed ? t('mcp.structure.fixed', { name: fixed.name }) : t('mcp.structure.free')}</p>
        {likeError && <p className="cv-banner cv-banner--error" role="alert">{t(`mcp.write.errors.${likeError}`)}</p>}
        <TableEditor table={table} items={items} lists={lists} built={built} onChange={setTable} showName={kind !== 'file'}
          locked={fixed ? (fixed.keys ? 'all' : true) : false} />
      </section>

      <section className="db-step mc-write" aria-label={t('mcp.write.label')}>
        {problem && <p className="ax-note ax-note--warn">{t(`mcp.write.problems.${problem.code}`, { name: problem.name })}</p>}
        {missing.length > 0 && <p className="ax-note ax-note--warn">{t('mcp.write.missing', { columns: missing.join(', ') })}</p>}
        {asks && !problem && (
          <label className="mc-agree">
            <input type="checkbox" className="cv-check" checked={isAgreed} disabled={disabled || writing} onChange={(e) => setAgreed(e.target.checked ? { items, target } : null)} />
            <span>{t('mcp.write.partial', { count: items.length })}</span>
          </label>
        )}
        {kind === 'script'
          ? script && (
            <>
              <div className="mc-actions">
                <button type="button" className="cv-btn cv-btn--primary" onClick={() => download(script, `${table.name}.sql`, 'application/sql')}>
                  {t('dbLoad.output.download', { name: `${table.name}.sql` })}
                </button>
                <button type="button" className="cv-btn" onClick={() => navigator.clipboard?.writeText(script).then(() => setCopied(script)).catch(() => {})}>
                  {t(copied === script ? 'converter.actions.copied' : 'common.copy')}
                </button>
              </div>
              {lines.length > PREVIEW_LINES && <p className="ax-note">{t('dbLoad.output.truncated', { shown: PREVIEW_LINES, total: lines.length })}</p>}
              <pre className="cv-code db-out__code" dir="ltr" tabIndex={0}><code>{lines.slice(0, PREVIEW_LINES).join('\n')}</code></pre>
            </>
          )
          : target && !isOnline && (
            <>
              <Preview state={state} />
              <div className="mc-actions">
                {/* once written, the same rows are not written again by a second click */}
                <button type="button" className="cv-btn cv-btn--primary" disabled={disabled || writing || state.busy || deferred !== table || Boolean(problem) || Boolean(status?.done) || (asks && !isAgreed)} onClick={write}>
                  {t(`mcp.write.actions.${action}`, { name: target.name, table: table.name })}
                </button>
              </div>
            </>
          )}
        {isOnline && target && <OnlineWrite kind={kind} online={online} table={table} items={items} problem={problem} disabled={disabled || (asks && !isAgreed)} />}
        <div role="status">
          {writing && <p>{t('mcp.write.writing')}</p>}
          {status?.undone && <p className="cv-banner">{t('mcp.write.undone', { name: target.name })}</p>}
          {status?.done && (
            <div className="cv-banner cv-banner--ok mc-done">
              <span>
                <strong>{t(target.handle ? 'mcp.write.done' : 'mcp.write.downloaded', { name: target.name })}</strong>{' '}
                {t('mcp.write.added', { count: status.done.added })}
                {status.done.updated > 0 && <> {t('mcp.write.updated', { count: status.done.updated })}</>}
                {status.done.same > 0 && <> {t('mcp.preview.unchanged', { count: status.done.same })}.</>}
                {status.done.left > 0 && <> {t('mcp.write.left', { count: status.done.left })}</>}
                {status.done.removed > 0 && <> {t('mcp.write.removed', { count: status.done.removed })}</>}
                {status.done.cut > 0 && <> {t(target.format === 'pdf' ? 'mcp.write.cutPdf' : 'mcp.write.cut', { count: status.done.cut })}</>}
                {status.done.unknown > 0 && <> {t('mcp.write.unknown', { count: status.done.unknown })}</>}
                {status.done.converted && <> {t('mcp.write.converted')}</>}
              </span>
              {status.before && <button type="button" className="cv-btn cv-btn--small" onClick={undo}>{t('mcp.write.undo')}</button>}
            </div>
          )}
        </div>
        {(status?.error || status?.undoError) && (
          <div className="cv-banner cv-banner--error" role="alert">
            <p>{status.error?.code === 'stale' ? t('mcp.preview.stale') : t(`mcp.write.errors.${status.undoError ?? status.error.code}`, { row: status.error?.row ?? 1 })}</p>
            {status.error?.message && <pre className="mc-words" dir="ltr">{status.error.message}</pre>}
          </div>
        )}
      </section>
    </>
  )
}

export default Write
