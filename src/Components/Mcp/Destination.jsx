"use client";

import React, { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { MODES, TARGETS } from '../../utils/dbTargets'
import { canWriteFiles, loadSqlite, newFile, openFile } from '../../utils/pickFile'
import { readSqlite } from '../../utils/sqliteFile'
import { readTableFile } from '../../utils/tableFile'
import GoogleSheet from './GoogleSheet'
import Postgres from './Postgres'
import './online.css'

export const KINDS = ['file', 'sqlite', 'script']
/** Destinations written by OnlineWrite.jsx. */
export const ONLINE_KINDS = ['google', 'postgres']
export const FILE_MODES = ['append', 'new', 'replace']
const SQL_TARGETS = Object.keys(TARGETS).filter((id) => TARGETS[id].family === 'sql')

export const FILE_ACCEPT = {
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': ['.xlsx'],
  'application/vnd.ms-excel.sheet.macroEnabled.12': ['.xlsm'],
  'text/csv': ['.csv'],
  'application/json': ['.json'],
  'application/x-ndjson': ['.jsonl', '.ndjson'],
}
const NEW_FILES = {
  xlsx: { 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': ['.xlsx'] },
  csv: { 'text/csv': ['.csv'] },
  json: { 'application/json': ['.json'] },
  jsonl: { 'application/x-ndjson': ['.jsonl'] },
  pdf: { 'application/pdf': ['.pdf'] },
}
const DB_ACCEPT = { 'application/vnd.sqlite3': ['.sqlite', '.sqlite3', '.db', '.db3'] }

const NEW_TABLE = ''

/** A hidden file input as a function: shows it, resolves to the file or null. */
export const useFileInput = () => {
  const input = useRef(null)
  const waiting = useRef(null)
  const ask = (accept) => new Promise((resolve) => {
    waiting.current?.(null)
    waiting.current = resolve
    input.current.accept = Object.values(accept).flat().join(',')
    input.current.click()
  })
  const answer = (file) => { waiting.current?.(file); waiting.current = null }
  const element = (
    <input ref={input} type="file" hidden onCancel={() => answer(null)}
      onChange={(e) => { const file = e.target.files?.[0] ?? null; e.target.value = ''; answer(file) }} />
  )
  return [element, ask]
}

let opened = 0

/**
 * Where the rows go. value:
 *   { kind, format, file, db, online, fileMode, dbMode, target, createTables, restore? }
 *   file: { id, isNew, name, handle, bytes, info } info: readTableFile; db: { id, isNew, name, handle, bytes, tables, table }
 *   online: see GoogleSheet.jsx and Postgres.jsx; its mode is also in dbMode. restore: the online destination of a saved recipe
 */
const Destination = ({ value, onChange, baseName, disabled }) => {
  const { t } = useTranslation()
  const [error, setError] = useState(null)
  const [input, ask] = useFileInput()
  const { kind, file, db, online } = value
  const [hasGoogle, setHasGoogle] = useState(kind === 'google')
  // what was chosen in each online destination, and the access to it: in memory only
  const kept = useRef({})
  if (online) kept.current[online.kind] = online
  const sessions = useRef({ [online?.kind]: online?.session })

  useEffect(() => {
    let gone = false
    const ask = async () => {
      const { google } = await (await fetch('/api/online')).json()
      if (!gone && google) setHasGoogle(true)
    }
    ask().catch(() => {}) // without an answer, the choice is not offered
    return () => { gone = true }
  }, [])

  const kinds = [...KINDS, ...ONLINE_KINDS.filter((k) => k !== 'google' || hasGoogle)]
  const pickKind = (k) => {
    setError(null)
    const before = ONLINE_KINDS.includes(k) ? kept.current[k] ?? null : null
    onChange({ kind: k, online: before, restore: null, dbMode: before ? before.mode : MODES.includes(value.dbMode) ? value.dbMode : 'insert' })
  }
  const setOnline = (next) => onChange({ online: next, ...(next && { dbMode: next.mode, restore: null }) })
  const onlineProps = {
    online: online?.kind === kind ? online : null, restore: value.restore, onChange: setOnline, disabled,
    session: sessions.current[kind], onSession: (session) => { sessions.current[kind] = session },
  }

  const choose = async (work) => {
    setError(null)
    try {
      const patch = await work()
      if (patch) onChange(patch)
    } catch (e) {
      setError(e.code ?? 'unreadable')
    }
  }
  const pickFile = () => choose(async () => {
    const picked = await openFile(FILE_ACCEPT, () => ask(FILE_ACCEPT))
    return picked && { file: { ...picked, id: ++opened, info: readTableFile(picked.name, picked.bytes) } }
  })
  const makeFile = () => choose(async () => {
    const picked = await newFile(`${baseName}.${value.format}`, NEW_FILES[value.format])
    return picked && { file: { ...picked, id: ++opened, isNew: true, format: value.format } }
  })
  const pickDb = () => choose(async () => {
    const picked = await openFile(DB_ACCEPT, () => ask(DB_ACCEPT))
    if (!picked) return null
    const tables = readSqlite(await loadSqlite(), picked.bytes)
    return { db: { ...picked, id: ++opened, tables, table: tables[0]?.name ?? NEW_TABLE } }
  })
  const makeDb = () => choose(async () => {
    const picked = await newFile(`${baseName}.sqlite`, DB_ACCEPT)
    return picked && { db: { ...picked, id: ++opened, isNew: true, tables: [], table: NEW_TABLE } }
  })
  const setSheet = (sheet) => choose(async () => ({ file: { ...file, id: ++opened, info: readTableFile(file.name, file.bytes, { sheet }) } }))

  const select = (label, current, options, set) => (
    <label className="at-field">
      <span>{label}</span>
      <select className="cv-select" value={current} disabled={disabled} onChange={(e) => set(e.target.value)}>
        {options.map(([v, text]) => <option key={v} value={v}>{text}</option>)}
      </select>
    </label>
  )
  const chosen = kind === 'file' ? file : kind === 'sqlite' ? db : null

  return (
    <div className="mc-dest">
      {input}
      <div className="db-seg mc-kinds" role="radiogroup" aria-label={t('mcp.steps.destination')}>
        {kinds.map((k) => (
          <label key={k} className={kind === k ? 'is-on' : undefined}>
            <input type="radio" name="mcp-destination" checked={kind === k} disabled={disabled} onChange={() => pickKind(k)} />
            <strong>{t(`mcp.dest.${k}`)}</strong>
            <span>{t(`mcp.dest.${k}Hint`)}</span>
          </label>
        ))}
      </div>

      {kind === 'google' && <GoogleSheet {...onlineProps} baseName={baseName} />}
      {kind === 'postgres' && <Postgres {...onlineProps} />}
      {['file', 'sqlite'].includes(kind) && (
        <div className="mc-pick">
          {chosen && (
            <p className="mc-chosen">
              <bdi dir="ltr">{chosen.name}</bdi>
              <span>
                {chosen.isNew ? t('mcp.dest.isNew') : kind === 'file' ? t('converter.file.rows', { count: chosen.info.rows.length }) : t('mcp.dest.tables', { count: chosen.tables.length })}
              </span>
            </p>
          )}
          <button type="button" className={`cv-btn${chosen ? '' : ' cv-btn--primary'}`} disabled={disabled} onClick={kind === 'file' ? pickFile : pickDb}>
            {t(chosen ? 'mcp.dest.other' : `mcp.dest.pick.${kind}`)}
          </button>
          <span className="mc-new">
            {kind === 'file' && (
              <select className="cv-select" value={value.format} disabled={disabled} aria-label={t('mcp.dest.format')}
                onChange={(e) => onChange({ format: e.target.value })}>
                {Object.keys(NEW_FILES).map((f) => <option key={f} value={f}>{t(`mcp.dest.formats.${f}`)}</option>)}
              </select>
            )}
            <button type="button" className="cv-btn" disabled={disabled} onClick={kind === 'file' ? makeFile : makeDb}>{t(`mcp.dest.make.${kind}`)}</button>
          </span>
        </div>
      )}
      {error && <p className="cv-banner cv-banner--error" role="alert">{t(`mcp.write.errors.${error}`)}</p>}

      <div className="ax-fields mc-fields">
        {kind === 'file' && file && !file.isNew && (
          <>
            {file.info.sheets?.length > 1 && select(t('mcp.dest.sheet'), file.info.sheet, file.info.sheets.map((s) => [s, s]), setSheet)}
            {file.info.columns.length > 0 && select(t('mcp.dest.mode'), value.fileMode, FILE_MODES.map((m) => [m, t(`mcp.dest.modes.${m}`)]), (fileMode) => onChange({ fileMode }))}
          </>
        )}
        {kind === 'sqlite' && db && !db.isNew && (
          <>
            {select(t('mcp.dest.table'), db.table, [...db.tables.map((tb) => [tb.name, `${tb.name} (${tb.count})`]), [NEW_TABLE, t('mcp.dest.newTable')]],
              (table) => onChange({ db: { ...db, table } }))}
            {db.table !== NEW_TABLE && select(t('mcp.dest.mode'), value.dbMode, MODES.map((m) => [m, t(`dbLoad.modes.${m}`)]), (dbMode) => onChange({ dbMode }))}
          </>
        )}
        {kind === 'script' && (
          <>
            {select(t('dbLoad.steps.target'), value.target, SQL_TARGETS.map((id) => [id, TARGETS[id].label]), (target) => onChange({ target }))}
            {select(t('mcp.dest.mode'), value.dbMode, MODES.map((m) => [m, t(`dbLoad.modes.${m}`)]), (dbMode) => onChange({ dbMode }))}
            <label className="db-check">
              <input type="checkbox" className="cv-check" checked={value.createTables} onChange={(e) => onChange({ createTables: e.target.checked })} />
              {t('dbLoad.options.createTables')}
            </label>
          </>
        )}
      </div>
      {['file', 'sqlite'].includes(kind) && !canWriteFiles() && <p className="ax-note">{t('mcp.dest.copyOnly')}</p>}
    </div>
  )
}

export default Destination
