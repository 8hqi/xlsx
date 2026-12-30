"use client";

import React, { useEffect, useId, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { MODES } from '../../utils/dbTargets'
import { connectionProblem, parsePgUrl } from '../../utils/mcp/postgres'
import { SignInLink, useSignedIn } from '../SignedIn'
import { OnlineError } from './OnlineError'

const EMPTY = { host: '', port: '5432', database: '', user: '', password: '', security: 'verify', ca: '' }
const SECURITY = ['verify', 'ca', 'none']
const FIELDS = ['host', 'port', 'database', 'user', 'password']
const NEW = -1
let sessions = 0

const connectionOf = ({ security, ca, ...fields }) => ({
  ...Object.fromEntries(FIELDS.map((f) => [f, f === 'password' ? fields[f] : fields[f].trim()])),
  verify: security !== 'none',
  ca: security === 'ca' ? ca : '',
})

/** Asks the server, which opens the connection. @throws {{ code, message?, field?, row? }} */
export async function askPostgres(path, body) {
  let response
  try {
    response = await fetch(`/api/online/postgres/${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body })
  } catch {
    throw Object.assign(new Error(), { code: 'network' })
  }
  const reply = await response.json().catch(() => null)
  if (response.ok && reply) return reply
  // a proxy in front of the site answers with a page of its own
  const code = reply?.code ?? (response.status === 413 ? 'tooLarge' : 'network')
  throw Object.assign(new Error(reply?.message ?? ''), { code, field: reply?.field, row: reply?.row })
}

/**
 * Choosing a table of a PostgreSQL database. The connection stays in the memory of the page.
 * online: { kind, id, name, schema, isNew, columns?, keys?, mode, session }, or null until the tables are listed
 *   (a recipe keeps some of it: see savedDestination in replay.js)
 * restore: the choice of a saved recipe { target: its schema, table, mode }, not to be trusted; session: the connection used before, if any
 */
const Postgres = ({ online, restore, onChange, session: given, onSession, disabled }) => {
  const { t } = useTranslation()
  const id = useId()
  const signedIn = useSignedIn()
  const [session, setSession] = useState(given ?? null) // { id, connection, tables, schemas, cut }
  const [form, setForm] = useState(session?.form ?? EMPTY)
  const [editing, setEditing] = useState(!session)
  const [pasted, setPasted] = useState('')
  const [notUrl, setNotUrl] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const box = useRef(null)

  const set = (patch) => { setForm((f) => ({ ...f, ...patch })); setError(null) }
  /** The string holds the password: once read, it leaves the screen. */
  const takeUrl = (text) => {
    const fields = parsePgUrl(text)
    setNotUrl(!fields && Boolean(text.trim()))
    if (!fields) return false
    set(fields)
    setPasted('')
    return true
  }

  const choose = (index, from = session, mode = 'insert', schema = online?.isNew ? online.schema : null) => {
    const table = from.tables[index]
    onChange(table
      ? { kind: 'postgres', id: `${from.id}|${table.schema}.${table.name}`, name: table.name, schema: table.schema, columns: table.columns, keys: true, mode, session: from }
      : { kind: 'postgres', id: `${from.id}|new`, name: from.connection.database, schema: from.schemas.includes(schema) ? schema : from.schemas[0], isNew: true, mode: 'insert', session: from })
  }

  /** The first choice: the table on screen, or the one of the recipe, or the first one. */
  const begin = (from) => {
    if (!from.tables.length && !from.schemas.length) {
      onChange(null)
      setError({ code: 'noTables' })
      return
    }
    const wanted = online && !online.isNew ? { target: online.schema, table: online.name, mode: online.mode } : restore
    const same = wanted ? from.tables.findIndex((tb) => tb.schema === wanted.target && tb.name === wanted.table) : -1
    if (same >= 0) choose(same, from, MODES.includes(wanted.mode) ? wanted.mode : 'insert')
    // a table that is gone is made again, rather than writing in another one
    else choose(from.tables.length && (!wanted || !from.schemas.length) ? 0 : NEW, from, 'insert', wanted?.target)
  }
  const start = useRef(null)
  start.current = () => { if (session && !online) begin(session) }
  useEffect(() => { start.current() }, [restore])

  const connect = async () => {
    const connection = connectionOf(form)
    const field = connectionProblem(connection) ?? (form.security === 'ca' && !form.ca.trim() ? 'ca' : null)
    if (field) {
      setError({ code: 'connection', field })
      box.current?.querySelector(`[data-field="${field}"]`)?.focus()
      return
    }
    setBusy(true)
    setError(null)
    try {
      const found = await askPostgres('tables', JSON.stringify({ connection }))
      const next = { ...found, id: ++sessions, connection, form, toJSON: () => undefined }
      setSession(next)
      setEditing(false)
      onSession(next)
      begin(next)
    } catch (e) {
      setError(e)
    } finally {
      setBusy(false)
    }
  }
  const readCa = async (file) => { if (file) set({ ca: await file.slice(0, 65_536).text() }) }

  if (!signedIn) {
    return (
      <div className="mo">
        <p className="ax-note">{t('mcp.online.pg.account')}</p>
        <div className="mc-actions"><SignInLink className="cv-btn cv-btn--primary" /></div>
        <p className="ax-note">{t('mcp.online.pg.local')}</p>
      </div>
    )
  }

  const failed = <OnlineError error={error} />
  if (editing) {
    return (
      <div className="mo" ref={box}>
        <p className="ax-note">{t('mcp.online.pg.why')}</p>
        <form className="mo-form" noValidate autoComplete="off" onSubmit={(e) => { e.preventDefault(); if (!busy) connect() }}>
          <label className="at-field">
            <span>{t('mcp.online.pg.url')}</span>
            <input className="cv-input" type="password" autoComplete="off" dir="ltr" placeholder="postgresql://…" value={pasted} disabled={busy}
              aria-describedby={`${id}-url`} onChange={(e) => { setPasted(e.target.value); setNotUrl(false) }} onBlur={() => takeUrl(pasted)}
              onPaste={(e) => { if (takeUrl(e.clipboardData.getData('text'))) e.preventDefault() }} />
            <small id={`${id}-url`} className="ax-note">{t(notUrl ? 'mcp.online.pg.notUrl' : 'mcp.online.pg.urlHint')}</small>
          </label>
          <div className="mo-fields">
            {FIELDS.map((name) => (
              <label key={name} className={`at-field mo-${name}`}>
                <span>{t(`mcp.online.pg.${name}`)}</span>
                <input className="cv-input" data-field={name} type={name === 'password' ? 'password' : 'text'} dir="ltr" spellCheck="false" autoCapitalize="none"
                  autoComplete={name === 'password' ? 'new-password' : 'off'} inputMode={name === 'port' ? 'numeric' : undefined} disabled={busy}
                  aria-invalid={error?.field === name || undefined} value={form[name]} onChange={(e) => set({ [name]: e.target.value })} />
              </label>
            ))}
          </div>
          <label className="at-field">
            <span>{t('mcp.online.pg.security')}</span>
            <select className="cv-select" value={form.security} disabled={busy} aria-describedby={`${id}-security`} onChange={(e) => set({ security: e.target.value })}>
              {SECURITY.map((s) => <option key={s} value={s}>{t(`mcp.online.pg.securities.${s}`)}</option>)}
            </select>
          </label>
          <p id={`${id}-security`} className={`ax-note${form.security === 'none' ? ' ax-note--warn' : ''}`}>{t(`mcp.online.pg.securityHints.${form.security}`)}</p>
          {form.security === 'ca' && (
            <div className="mo-ca">
              <label className="at-field">
                <span>{t('mcp.online.pg.ca')}</span>
                <textarea className="cv-input" data-field="ca" rows={4} dir="ltr" spellCheck="false" placeholder="-----BEGIN CERTIFICATE-----" value={form.ca} disabled={busy}
                  aria-invalid={error?.field === 'ca' || undefined} onChange={(e) => set({ ca: e.target.value })} />
              </label>
              <label className="mo-file">
                <span>{t('mcp.online.pg.caFile')}</span>
                <input type="file" accept=".crt,.pem,.cer" disabled={busy} onChange={(e) => readCa(e.target.files?.[0])} />
              </label>
            </div>
          )}
          <div className="mc-actions">
            <button type="submit" className="cv-btn cv-btn--primary" disabled={disabled || busy}>{t('mcp.online.pg.connect')}</button>
            {session && <button type="button" className="cv-btn" disabled={busy} onClick={() => { setForm(session.form); setError(null); setEditing(false) }}>{t('mcp.online.pg.keep')}</button>}
          </div>
          <p className="ax-note" role="status">{busy ? t('mcp.online.pg.connecting') : ''}</p>
        </form>
        {failed}
        <p className="ax-note">{t('mcp.online.pg.local')}</p>
      </div>
    )
  }

  const index = online && !online.isNew ? session.tables.findIndex((tb) => tb.schema === online.schema && tb.name === online.name) : NEW
  const schemas = [...new Set(session.tables.map((tb) => tb.schema))]
  return (
    <div className="mo">
      <div className="mc-pick">
        <p className="mc-chosen">
          <bdi dir="ltr">{session.connection.database}</bdi>
          <span><bdi dir="ltr">{session.connection.host}</bdi></span>
        </p>
        <button type="button" className="cv-btn cv-btn--small" disabled={disabled || busy} onClick={connect}>{t('mcp.online.pg.refresh')}</button>
        <button type="button" className="cv-btn cv-btn--small" disabled={disabled || busy} onClick={() => { setError(null); setEditing(true) }}>{t('mcp.online.pg.change')}</button>
      </div>
      {online && (
        <div className="ax-fields mc-fields">
          <label className="at-field">
            <span>{t('mcp.dest.table')}</span>
            <select className="cv-select" value={index} disabled={disabled || busy} onChange={(e) => choose(Number(e.target.value))}>
              {session.schemas.length > 0 && <option value={NEW}>{t('mcp.dest.newTable')}</option>}
              {schemas.map((schema) => (
                <optgroup key={schema} label={schema}>
                  {session.tables.map((tb, i) => tb.schema === schema && <option key={i} value={i}>{tb.name}</option>)}
                </optgroup>
              ))}
            </select>
          </label>
          {online.isNew && session.schemas.length > 1 && (
            <label className="at-field">
              <span>{t('mcp.online.pg.schema')}</span>
              <select className="cv-select" value={online.schema} disabled={disabled || busy} onChange={(e) => onChange({ ...online, schema: e.target.value })}>
                {session.schemas.map((s) => <option key={s} value={s}>{s}</option>)}
              </select>
            </label>
          )}
          {!online.isNew && (
            <label className="at-field">
              <span>{t('mcp.dest.mode')}</span>
              <select className="cv-select" value={online.mode} disabled={disabled || busy} onChange={(e) => onChange({ ...online, mode: e.target.value })}>
                {MODES.map((m) => <option key={m} value={m}>{t(`dbLoad.modes.${m}`)}</option>)}
              </select>
            </label>
          )}
        </div>
      )}
      {session.cut && <p className="ax-note">{t('mcp.online.pg.cut', { count: session.tables.length })}</p>}
      <p className="ax-note" role="status">{busy ? t('mcp.online.pg.connecting') : ''}</p>
      {failed}
    </div>
  )
}

export default Postgres
