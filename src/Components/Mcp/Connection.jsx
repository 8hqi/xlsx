"use client";

import React, { useId } from 'react'
import { useTranslation } from 'react-i18next'
import { normalizeUrl } from '../../utils/http'
import Credentials from '../ApiToExcel/Credentials'
import { SignInLink } from '../SignedIn'
import Failure from './Failure'

export const hostOf = (url) => { try { return new URL(url).host } catch { return url } }

/**
 * The address of the server, the credentials, what is going on, and what went wrong.
 * mcp: what useMcpServer returned. busyText: for the other things the page runs; failureNote: added to the failure.
 * children: right under the address (the servers to choose from).
 */
const Connection = ({ mcp, busyText, failureNote, children }) => {
  const { t } = useTranslation()
  const id = useId()
  const {
    signedIn, address, setAddress, setUrl, urlError, urlInput, via, headerRows, setHeaderRows, auth, setAuth,
    server, connect, signIn, oauthClient, setOauthClient, signInUrl, busy, progress, failure, stop,
  } = mcp
  const host = failure ? hostOf(failure.url) : ''
  const needsAuth = failure && (failure.error.code === 'auth' || failure.step === 'signIn')
  const canUseServer = failure && ['network', 'sessionHidden'].includes(failure.error.code) && via === 'browser'

  return (
    <>
      <form className="at-line ax-line" noValidate onSubmit={(e) => { e.preventDefault(); if (!busy) connect() }}>
        <label className="visually-hidden" htmlFor={`${id}-url`}>{t('mcp.url')}</label>
        <input ref={urlInput} id={`${id}-url`} className="at-line__url" value={address.url} dir="ltr" spellCheck="false"
          autoComplete="url" inputMode="url" placeholder="https://mcp.example.com/mcp"
          aria-invalid={urlError ? true : undefined} aria-describedby={`${id}-hint`} onChange={(e) => setUrl(e.target.value)} />
        <button type="submit" className="field-btn at-line__send" disabled={Boolean(busy)}>{t(server ? 'mcp.reconnect' : 'mcp.connect')}</button>
      </form>

      <div className="at-under">
        <p id={`${id}-hint`} className={urlError ? 'cv-field-error' : 'at-under__hint'} role={urlError ? 'alert' : undefined}>
          {urlError ? (urlError === 'https' ? t('mcp.httpsOnly') : t(`apiTester.errors.${urlError}`)) : t('mcp.hint')}
        </p>
        <fieldset className="at-via" disabled={Boolean(busy)}>
          <legend>{t('apiTester.via.label')}</legend>
          {(signedIn ? ['browser', 'server'] : ['browser']).map((v) => (
            <label key={v} className={via === v ? 'is-on' : undefined} title={t(`apiTester.via.${v}Title`)}>
              <input type="radio" name={`${id}-via`} checked={via === v} onChange={() => setAddress((a) => ({ ...a, via: v }))} />
              {t(`apiTester.via.${v}`)}
            </label>
          ))}
          {!signedIn && <SignInLink className="at-via__sign-in" title={t('apiTester.via.serverTitle')}>{t('apiTester.via.signIn')}</SignInLink>}
        </fieldset>
      </div>

      {children}

      <Credentials rows={headerRows} setRows={setHeaderRows} auth={auth} setAuth={setAuth} disabled={Boolean(busy)} />

      <div role="status" className={busy ? 'cv-panel ax-progress' : undefined}>
        {busy && (
          <>
            <p className="ax-progress__text">
              {busyText ? busyText : busy === 'pages' && progress
                ? <><strong>{t('apiToExcel.pages', { count: progress.pages })}</strong><span>{t('converter.file.rows', { count: progress.items })}</span></>
                : t(`mcp.busy.${busy}`, { host: hostOf(server?.url ?? normalizeUrl(address.url) ?? '') })}
            </p>
            {progress?.waiting > 0 && <p className="ax-note">{t('apiToExcel.progress.waiting', { seconds: Math.ceil(progress.waiting / 1000) })}</p>}
            {busy === 'signIn' && signInUrl && (
              <p className="ax-note">{t('mcp.oauth.blocked')} <a href={signInUrl} target="_blank" rel="noreferrer">{t('mcp.oauth.open')}</a></p>
            )}
            <button type="button" className="cv-btn" onClick={() => stop()}>{t('apiToExcel.stop')}</button>
          </>
        )}
      </div>

      {failure && failure.error.code !== 'auth' && (
        <Failure error={failure.error} host={host}>
          {failureNote}
          {canUseServer && (signedIn
            ? <button type="button" className="cv-btn cv-btn--primary" onClick={() => connect('server')}>{t('apiTester.failure.network.retry')}</button>
            : <SignInLink className="cv-btn cv-btn--primary">{t('apiTester.failure.network.signIn')}</SignInLink>)}
        </Failure>
      )}
      {needsAuth && !busy && (
        <section className="cv-panel mc-auth" aria-labelledby={`${id}-auth`}>
          <h2 className="cv-panel__title" id={`${id}-auth`}>{t('mcp.oauth.title', { host })}</h2>
          <p>{t('mcp.oauth.text', { host })}</p>
          {oauthClient.needed && (
            <>
              <p className="ax-note ax-note--warn">{t('mcp.oauth.clientText')}</p>
              <p className="ax-note"><code dir="ltr">{`${window.location.origin}/oauth/mcp`}</code></p>
              <div className="ax-fields mc-fields">
                <label className="at-field"><span>{t('mcp.oauth.clientId')}</span>
                  <input className="cv-input cv-input--key" value={oauthClient.id} dir="ltr" spellCheck="false" autoComplete="off"
                    onChange={(e) => setOauthClient((c) => ({ ...c, id: e.target.value }))} /></label>
                <label className="at-field"><span>{t('mcp.oauth.clientSecret')}</span>
                  <input className="cv-input cv-input--key" type="password" value={oauthClient.secret} dir="ltr" autoComplete="off"
                    onChange={(e) => setOauthClient((c) => ({ ...c, secret: e.target.value }))} /></label>
              </div>
            </>
          )}
          <button type="button" className="cv-btn cv-btn--primary mc-go" disabled={oauthClient.needed && !oauthClient.id.trim()} onClick={signIn}>
            {t('mcp.oauth.signIn', { host })}
          </button>
          <p className="ax-note">{t('mcp.oauth.orToken')}</p>
        </section>
      )}
    </>
  )
}

export default Connection
