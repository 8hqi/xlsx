"use client";

import React, { useEffect, useId, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { buildHeaders, normalizeUrl, requestErrors } from '../../utils/http'
import { performRequest } from '../../utils/sendRequest'
import { announcedTotal, detectPaging, fetchAll, findLists, responseError } from '../../utils/fetchPages'
import { useSessionState } from '../../utils/useSessionState'
import { SignInLink, useSignedIn } from '../SignedIn'
import Credentials from './Credentials'
import Failure from './Failure'
import PagingForm, { pagingErrors, pagingToForm, formToPaging } from './PagingForm'
import Result from './Result'
import '../Converter/converter.css'
import '../field.css'
import '../field-app.css'
import '../ApiTester/api-tester.css'
import './api-to-excel.css'

const EXAMPLE = 'https://jsonplaceholder.typicode.com/posts?_page=1&_limit=10'
const MAX_ITEMS = 100_000
// the MCP Data Kit server takes 120 requests per minute from a user: stay under it. Directly, just leave the API some air.
const DELAY = { server: 600, browser: 100 }
// credentials are kept in memory only: neither the headers nor the authentication go to sessionStorage
const INITIAL = { url: '', via: 'browser' }
const FIRST_HEADERS = [{ id: 'h-accept', on: true, key: 'Accept', value: 'application/json' }]
const NO_AUTH = { type: 'none', token: '', user: '', password: '' }

// an address with a password or a key in it is not stored either
const holdsNoSecret = ({ url }) => !/\/\/[^/?#]*@|[?&][^=&]*(key|token|secret|pass|pwd|auth|sig|session)[^=&]*=/i.test(url)

const hostOf = (url) => {
  try { return new URL(url).host } catch { return url }
}

const ApiToExcel = () => {
  const { t } = useTranslation()
  const id = useId()
  const signedIn = useSignedIn()
  const [source, setSource] = useSessionState('apiToExcel', INITIAL, holdsNoSecret)
  const [headerRows, setHeaderRows] = useState(FIRST_HEADERS)
  const [auth, setAuth] = useState(NO_AUTH)
  const [urlError, setUrlError] = useState('')
  const [first, setFirst] = useState(null) // the first page: { url, response, lists, list, total, guess } or { url, error }
  const [form, setForm] = useState(null) // the paging, as typed
  const [formErrors, setFormErrors] = useState({})
  const [running, setRunning] = useState(null) // { kind: 'first' | 'all', url, pages, items, total, waiting }
  const [result, setResult] = useState(null) // what fetchAll returned, and its config
  const abort = useRef(null)
  const urlInput = useRef(null)
  // the server only sends for signed in users; the choice may remain from before signing out
  const sendVia = signedIn ? source.via : 'browser'
  const headers = useMemo(() => buildHeaders(headerRows, auth, { hasBody: false }), [headerRows, auth])

  // a custom header may hold a key: it must not follow a redirection to another site
  const redirect = Object.keys(headers).some((k) => !/^(accept|content-type|authorization)$/i.test(k)) ? 'error' : 'follow'

  // leaving the page stops the requests
  useEffect(() => () => abort.current?.abort(), [])

  const start = () => {
    abort.current?.abort()
    abort.current = new AbortController()
    return abort.current
  }

  // what was read belongs to the previous URL
  const setUrl = (url) => {
    abort.current?.abort()
    setRunning(null)
    setSource((s) => ({ ...s, url }))
    setUrlError('')
    setFirst(null)
  }

  const showList = (url, response, lists, list) => {
    const paging = detectPaging(response, url, list.path)
    setFirst({ url, response, lists, list, total: announcedTotal(response, list.path), guess: !!paging.guess })
    setForm((f) => ({ ...pagingToForm(paging), maxPages: f?.maxPages ?? '50' }))
    setFormErrors({})
  }

  const readFirst = async (rawUrl = source.url, via = sendVia, sent = headers) => {
    const error = requestErrors({ method: 'GET', url: rawUrl }).url
    setUrlError(error ?? '')
    if (error) { urlInput.current?.focus(); return }
    const url = normalizeUrl(rawUrl)
    const controller = start()
    setSource({ url, via })
    setFirst(null)
    setResult(null)
    setRunning({ kind: 'first', url })
    try {
      const response = await performRequest({ method: 'GET', url, headers: sent, via, redirect, signal: controller.signal })
      if (controller.signal.aborted) return
      const lists = findLists(response.body.json)
      const problem = responseError(response) ?? (lists.length ? null : { code: 'noList', status: response.status })
      if (problem) setFirst({ url, error: problem })
      else showList(url, response, lists, lists[0])
    } catch (e) {
      if (!controller.signal.aborted) setFirst({ url, error: { code: e.code } })
    } finally {
      if (abort.current === controller) setRunning(null)
    }
  }

  // someone else's API: it must not receive the credentials typed for another one
  const readExample = () => {
    setAuth(NO_AUTH)
    setHeaderRows(FIRST_HEADERS)
    readFirst(EXAMPLE, sendVia, buildHeaders(FIRST_HEADERS, NO_AUTH, { hasBody: false }))
  }

  const readAll = async (previous) => {
    let config = previous?.config
    if (!previous) {
      const errors = pagingErrors(form)
      setFormErrors(errors)
      if (Object.keys(errors).length) {
        document.getElementById(`${id}-paging`)?.querySelector(`[data-field="${Object.keys(errors)[0]}"]`)?.focus()
        return
      }
      config = { url: first.url, paging: formToPaging(form), listPath: first.list.path, maxPages: Number(form.maxPages) }
    }
    // going on after the limit: as many pages again
    const maxPages = previous?.stopped === 'maxPages' ? previous.pages + config.maxPages : Math.max(config.maxPages, (previous?.pages ?? 0) + 1)
    const controller = start()
    const via = sendVia
    setResult(null)
    setRunning({ kind: 'all', url: config.url, pages: previous?.pages ?? 0, items: previous?.items.length ?? 0, total: previous?.total ?? first?.total })
    const done = await fetchAll({
      ...config,
      headers,
      maxPages,
      maxItems: MAX_ITEMS,
      delayMs: DELAY[via],
      signal: controller.signal,
      send: (request) => performRequest({ ...request, via, redirect }),
      onProgress: (p) => { if (abort.current === controller && !controller.signal.aborted) setRunning((r) => ({ ...r, waiting: undefined, ...p })) },
      resume: previous?.resume,
    })
    // another request took over; when the URL was edited or Stop pressed, what was read is still shown
    if (abort.current !== controller) return
    setRunning(null)
    setResult({ ...done, config })
  }

  const busy = running !== null
  const failure = first?.error
  // the credentials typed now may be for another API: only go on while the URL is the same
  const canResume = !busy && result?.resume && normalizeUrl(source.url) === result.config.url

  return (
    <main className="field cv cv--field at ax">
      <h1 className="field-title ax-title">{t('apiToExcel.title')}</h1>
      <p className="field-text">{t('apiToExcel.text')}</p>

      <form className="at-line ax-line" noValidate onSubmit={(e) => { e.preventDefault(); if (!busy) readFirst() }}>
        <label className="visually-hidden" htmlFor={`${id}-url`}>{t('apiToExcel.url')}</label>
        <input ref={urlInput} id={`${id}-url`} className="at-line__url" value={source.url} dir="ltr" spellCheck="false"
          autoComplete="url" inputMode="url" placeholder="https://api.example.com/customers?page=1"
          aria-invalid={urlError ? true : undefined} aria-describedby={urlError ? `${id}-url-error` : `${id}-hint`}
          onChange={(e) => setUrl(e.target.value)} />
        <button type="submit" className="field-btn at-line__send" disabled={busy}>{t('apiToExcel.readFirst')}</button>
      </form>

      <div className="at-under">
        {urlError
          ? <p className="cv-field-error" id={`${id}-url-error`} role="alert">{t(`apiTester.errors.${urlError}`)}</p>
          : <p className="at-under__hint" id={`${id}-hint`}>{t('apiToExcel.hint')}</p>}
        <fieldset className="at-via" disabled={busy}>
          <legend>{t('apiTester.via.label')}</legend>
          {(signedIn ? ['browser', 'server'] : ['browser']).map((via) => (
            <label key={via} className={sendVia === via ? 'is-on' : undefined} title={t(`apiTester.via.${via}Title`)}>
              <input type="radio" name={`${id}-via`} checked={sendVia === via} onChange={() => setSource((s) => ({ ...s, via }))} />
              {t(`apiTester.via.${via}`)}
            </label>
          ))}
          {!signedIn && (
            <SignInLink className="at-via__sign-in" title={t('apiTester.via.serverTitle')}>{t('apiTester.via.signIn')}</SignInLink>
          )}
        </fieldset>
      </div>

      <Credentials rows={headerRows} setRows={setHeaderRows} auth={auth} setAuth={setAuth} disabled={busy} />

      {/* always there, so that screen readers hear what is written in it */}
      <div role="status" className={busy ? 'cv-panel ax-progress' : undefined}>
        {running && (
          <>
            <p className="ax-progress__text">
              {running.kind === 'first'
                ? t('apiToExcel.progress.first', { host: hostOf(running.url) })
                : <>
                  <strong>{t('apiToExcel.pages', { count: running.pages })}</strong>
                  <span>{t('converter.file.rows', { count: running.items })}</span>
                  {running.total != null && <span>{t('apiToExcel.progress.total', { total: running.total.toLocaleString() })}</span>}
                </>}
            </p>
            {running.waiting > 0 && <p className="ax-note">{t('apiToExcel.progress.waiting', { seconds: Math.ceil(running.waiting / 1000) })}</p>}
            {running.kind === 'all' && running.total > 0 && (
              <progress className="ax-progress__bar" max={running.total} value={Math.min(running.items, running.total)} aria-label={t('apiToExcel.progress.label')} />
            )}
            <button type="button" className="cv-btn" onClick={() => abort.current?.abort()}>{t('apiToExcel.stop')}</button>
          </>
        )}
      </div>

      {!busy && !first && !result && (
        <section className="field-card ax-empty">
          <h2 className="ax-empty__title">{t('apiToExcel.empty.title')}</h2>
          <p>{t('apiToExcel.empty.text')}</p>
          <p>
            {t('apiToExcel.empty.example')}{' '}
            <button type="button" className="cv-link ax-example" dir="ltr" onClick={readExample}>{EXAMPLE}</button>
          </p>
        </section>
      )}

      {failure && (
        <Failure error={failure} host={hostOf(first.url)}>
          {failure.code === 'network' && sendVia === 'browser' && (signedIn
            ? <button type="button" className="cv-btn cv-btn--primary" onClick={() => readFirst(first.url, 'server')}>{t('apiTester.failure.network.retry')}</button>
            : <SignInLink className="cv-btn cv-btn--primary">{t('apiTester.failure.network.signIn')}</SignInLink>)}
        </Failure>
      )}

      {first?.lists && (
        <PagingForm
          id={`${id}-paging`}
          first={first}
          form={form}
          errors={formErrors}
          disabled={busy}
          onList={(index) => showList(first.url, first.response, first.lists, first.lists[index])}
          onChange={(patch) => { setForm((f) => ({ ...f, ...patch })); setFormErrors({}) }}
          onSubmit={() => readAll()}
        />
      )}

      {result && <Result result={result} host={hostOf(result.config.url)} onResume={canResume ? () => readAll(result) : null} />}
    </main>
  )
}

export default ApiToExcel
