"use client";

import React, { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { createSheetsClient } from '../../utils/mcp/googleSheets'
import { googleSignIn } from '../../utils/mcp/googleSignIn'

export const SHEET_MODES = ['append', 'replace']
const NEW = ''
const IS_ID = /^[\w-]{10,200}$/
let opened = 0

/** The access to Google, in memory only: { auth: { token, until }, client, files }. It is left out of anything saved as JSON. */
const newSession = (auth) => {
  const session = { auth, files: null, toJSON: () => undefined }
  session.client = createSheetsClient({ getToken: () => session.auth.token })
  return session
}

/** Signing in from a click. signIn() resolves to { token, until }, or null when it failed (see error) or was cancelled. */
export const useGoogleSignIn = () => {
  const [state, setState] = useState({}) // { busy, url, error }
  const abort = useRef(null)
  useEffect(() => () => abort.current?.abort(), [])
  const signIn = async () => {
    abort.current?.abort()
    const controller = abort.current = new AbortController()
    setState({ busy: true })
    try {
      const auth = await googleSignIn({ signal: controller.signal, onUrl: (url) => setState({ busy: true, url }) })
      setState({})
      return auth
    } catch (e) {
      if (abort.current === controller) setState({ error: ['aborted', 'cancelled'].includes(e.code) ? null : e.code ?? 'signIn' })
      return null
    }
  }
  return { ...state, signIn, cancel: () => abort.current?.abort() }
}

/** What is shown while the window of Google is open, or when it failed. */
export const GoogleWait = ({ google }) => {
  const { t } = useTranslation()
  return (
    <>
      {google.busy && (
        <div className="mo-wait" role="status">
          <p>{t('mcp.online.google.waiting')}</p>
          {google.url && <p className="ax-note">{t('mcp.oauth.blocked')} <a href={google.url} target="_blank" rel="noreferrer">{t('mcp.oauth.open')}</a></p>}
          <button type="button" className="cv-btn cv-btn--small" onClick={google.cancel}>{t('apiToExcel.stop')}</button>
        </div>
      )}
      {google.error && <p className="cv-banner cv-banner--error" role="alert">{t(`mcp.online.errors.${google.error}`)}</p>}
    </>
  )
}

/**
 * Choosing a Google spreadsheet: a new one, or one made here before (the only ones the access covers).
 * online: { kind, id, name, isNew, spreadsheet?, tab?, columns?, mode, session }, or null until a choice is made
 *   (a recipe keeps some of it: see savedDestination in replay.js)
 * restore: the choice of a saved recipe { id, sheet, name, mode }, not to be trusted; session: the access given before, if any
 */
const GoogleSheet = ({ online, restore, onChange, session: given, onSession, baseName, disabled }) => {
  const { t } = useTranslation()
  const google = useGoogleSignIn()
  const [session, setSession] = useState(given ?? null)
  const [files, setFiles] = useState(session?.files ?? null)
  const [book, setBook] = useState(online?.book ?? null) // { id, name, tabs }
  const [reading, setReading] = useState(false)
  const [error, setError] = useState(null) // { code, message }
  const asked = useRef(0)

  const give = (patch, from = session) => onChange({ kind: 'google', mode: 'append', ...patch, session: from })
  const makeNew = (name, from) => give({ id: 'new', name, isNew: true }, from)
  /** One reading at a time: the reply to an older choice is dropped. */
  const read = async (work) => {
    const mine = ++asked.current
    setReading(true)
    setError(null)
    try {
      const then = await work()
      if (mine === asked.current) then()
    } catch (e) {
      if (mine === asked.current) setError({ code: e.code ?? 'network', message: e.code === 'google' ? e.message : '' })
    } finally {
      if (mine === asked.current) setReading(false)
    }
  }
  const readFiles = (from = session) => read(async () => {
    const list = await from.client.list()
    return () => { from.files = list; setFiles(list) }
  })
  /** The first choice: the one of the recipe, or a new spreadsheet. */
  const begin = (from) => {
    if (IS_ID.test(restore?.id)) {
      setBook({ id: restore.id, name: restore.name ?? '', tabs: [] })
      open(restore.id, from, restore)
    } else {
      setBook(null)
      makeNew(restore?.name ?? baseName, from)
    }
  }
  const start = useRef(null)
  start.current = () => { if (session && !online) begin(session) }
  useEffect(() => { start.current() }, [restore])

  const connect = async () => {
    const auth = await google.signIn()
    if (!auth) return
    setError(null)
    if (session) {
      session.auth = auth
      if (online || !book) readFiles()
      else open(book.id)
      return
    }
    const next = newSession(auth)
    setSession(next)
    onSession(next)
    begin(next)
    if (!IS_ID.test(restore?.id)) readFiles(next)
  }

  const open = (id, from = session, wanted) => read(async () => {
    const { name, tabs } = await from.client.tabsOf(id)
    if (!tabs.length) throw Object.assign(new Error('gone'), { code: 'gone' })
    const tab = tabs.find((x) => x.name === wanted?.sheet) ?? tabs[0]
    return openTab({ id, name, tabs }, tab.name, from, SHEET_MODES.includes(wanted?.mode) ? wanted.mode : 'append')
  })
  const openTab = async (found, tab, from = session, mode = 'append') => {
    const columns = await from.client.readColumns(found.id, tab)
    return () => {
      setBook(found)
      give({ id: `${++opened}`, name: found.name, spreadsheet: found.id, tab, columns, mode: columns.length ? mode : 'append', book: found }, from)
    }
  }
  const choose = (id) => {
    if (id === NEW) {
      asked.current++
      setReading(false)
      setError(null)
      setBook(null)
      makeNew(baseName)
      return
    }
    onChange(null)
    setBook({ id, name: files?.find((f) => f.id === id)?.name ?? '', tabs: [] })
    open(id)
  }

  if (!session) {
    return (
      <div className="mo">
        <p className="ax-note">{t('mcp.online.google.why')}</p>
        <div className="mc-actions">
          <button type="button" className="cv-btn cv-btn--primary" disabled={disabled || google.busy} onClick={connect}>{t('mcp.online.google.connect')}</button>
        </div>
        <GoogleWait google={google} />
      </div>
    )
  }

  const locked = disabled || reading
  return (
    <div className="mo">
      <div className="ax-fields mc-fields">
        <label className="at-field">
          <span>{t('mcp.online.google.spreadsheet')}</span>
          <select className="cv-select" value={book?.id ?? NEW} disabled={locked} onChange={(e) => choose(e.target.value)}>
            <option value={NEW}>{t('mcp.online.google.new')}</option>
            {book && !files?.some((f) => f.id === book.id) && <option value={book.id}>{book.name}</option>}
            {files?.length > 0 && (
              <optgroup label={t('mcp.online.google.mine')}>
                {files.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
              </optgroup>
            )}
          </select>
        </label>
        {!book && online && (
          <label className="at-field">
            <span>{t('mcp.online.google.name')}</span>
            <input className="cv-input" value={online.name} maxLength={200} disabled={disabled} onChange={(e) => makeNew(e.target.value)} />
          </label>
        )}
        {book?.tabs.length > 1 && (
          <label className="at-field">
            <span>{t('mcp.dest.sheet')}</span>
            <select className="cv-select" value={online?.tab ?? ''} disabled={locked} onChange={(e) => read(() => openTab(book, e.target.value))}>
              {!online && <option value="" />}
              {book.tabs.map((tab) => <option key={tab.id} value={tab.name}>{tab.name}</option>)}
            </select>
          </label>
        )}
        {online?.columns?.length > 0 && (
          <label className="at-field">
            <span>{t('mcp.dest.mode')}</span>
            <select className="cv-select" value={online.mode} disabled={disabled} onChange={(e) => onChange({ ...online, mode: e.target.value })}>
              {SHEET_MODES.map((m) => <option key={m} value={m}>{t(`mcp.online.google.modes.${m}`)}</option>)}
            </select>
          </label>
        )}
      </div>
      {online?.mode === 'replace' && <p className="ax-note">{t('mcp.online.google.history')}</p>}
      <p className="ax-note">{t('mcp.online.google.only')}</p>
      <div className="mc-actions">
        <button type="button" className="cv-btn cv-btn--small" disabled={locked || google.busy} onClick={() => readFiles()}>{t('mcp.online.google.refresh')}</button>
        <button type="button" className="cv-btn cv-btn--small cv-btn--quiet" disabled={locked || google.busy} onClick={connect}>{t('mcp.online.google.again')}</button>
      </div>
      <p className="ax-note" role="status">{reading ? t('mcp.online.google.reading') : ''}</p>
      <GoogleWait google={google} />
      {error && (
        <div className="cv-banner cv-banner--error" role="alert">
          <p>{t(`mcp.online.errors.${error.code}`)}</p>
          {error.message && <pre className="mc-words" dir="ltr">{error.message}</pre>}
        </div>
      )}
    </div>
  )
}

export default GoogleSheet
