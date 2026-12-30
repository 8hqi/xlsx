"use client";

import React, { useEffect, useId, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import Failure from '../Mcp/Failure'
import { hostOf } from './call'
import { signInFor } from './signIn'

export const NO_ACCESS = { type: 'none', key: '', name: '', value: '', tokens: null }

/** What is on the screen -> what the API takes, undefined to keep the current access, null when something is missing. */
export function accessToSend({ type, key, name, value, tokens }) {
  if (type === 'keep') return undefined
  if (type === 'none') return { type: 'none' }
  if (type === 'key') return key.trim() ? { type: 'headers', headers: { Authorization: `Bearer ${key.trim()}` } } : null
  if (type === 'header') return name.trim() && value.trim() ? { type: 'headers', headers: { [name.trim()]: value.trim() } } : null
  return tokens
}

/**
 * How the server is reached while the user is away. Everything typed stays in memory until it is sent.
 * url: of the server; challenge: what it said when it refused; canKeep: there is an access already
 */
const Access = ({ url, value, onChange, challenge, canKeep, disabled }) => {
  const { t } = useTranslation()
  const id = useId()
  const host = hostOf(url)
  const [signing, setSigning] = useState(null) // { page } while the other window is open
  const [error, setError] = useState(null)
  const [typed, setTyped] = useState({ id: '', secret: '', needed: false })
  const abort = useRef(null)
  const change = (patch) => { setError(null); onChange({ ...value, ...patch }) }

  useEffect(() => () => abort.current?.abort(), [])

  const signIn = async () => {
    const controller = new AbortController()
    abort.current = controller
    setError(null)
    setSigning({ page: null })
    try {
      const tokens = await signInFor({ url, challenge, typed, signal: controller.signal, onPage: (page) => setSigning({ page }) })
      if (!controller.signal.aborted) onChange({ ...value, type: 'signIn', tokens })
    } catch (e) {
      if (controller.signal.aborted) return
      if (e.code === 'clientNeeded') setTyped((c) => ({ ...c, needed: true }))
      else setError(e)
    } finally {
      if (abort.current === controller) setSigning(null)
    }
  }
  const cancel = () => { abort.current?.abort(); setSigning(null) }

  return (
    <fieldset className="au-access" disabled={disabled}>
      <legend className="au-legend">{t('automations.access.title', { host })}</legend>
      <div className="au-choices">
        {[...(canKeep ? ['keep'] : []), 'none', 'key', 'header', 'signIn'].map((type) => (
          <label key={type} className="at-choice__item">
            <input type="radio" name={`${id}-type`} checked={value.type === type} onChange={() => { cancel(); change({ type }) }} />
            {t(`automations.access.${type}`)}
          </label>
        ))}
      </div>

      {value.type === 'key' && (
        <label className="at-field"><span>{t('automations.access.keyLabel')}</span>
          <input className="cv-input cv-input--key" type="password" value={value.key} dir="ltr" autoComplete="off" spellCheck="false"
            onChange={(e) => change({ key: e.target.value })} /></label>
      )}
      {value.type === 'header' && (
        <div className="ax-fields">
          <label className="at-field"><span>{t('automations.access.headerName')}</span>
            <input className="cv-input cv-input--key" value={value.name} dir="ltr" placeholder="X-Api-Key" autoComplete="off" spellCheck="false"
              onChange={(e) => change({ name: e.target.value })} /></label>
          <label className="at-field"><span>{t('automations.access.headerValue')}</span>
            <input className="cv-input cv-input--key" type="password" value={value.value} dir="ltr" autoComplete="off" spellCheck="false"
              onChange={(e) => change({ value: e.target.value })} /></label>
        </div>
      )}
      {value.type === 'signIn' && (
        <div className="au-sign">
          {typed.needed && !value.tokens && (
            <>
              <p className="ax-note ax-note--warn">{t('mcp.oauth.clientText')}</p>
              <p className="ax-note"><code dir="ltr">{`${window.location.origin}/oauth/mcp`}</code></p>
              <div className="ax-fields">
                <label className="at-field"><span>{t('mcp.oauth.clientId')}</span>
                  <input className="cv-input cv-input--key" value={typed.id} dir="ltr" autoComplete="off" spellCheck="false"
                    onChange={(e) => setTyped({ ...typed, id: e.target.value })} /></label>
                <label className="at-field"><span>{t('mcp.oauth.clientSecret')}</span>
                  <input className="cv-input cv-input--key" type="password" value={typed.secret} dir="ltr" autoComplete="off"
                    onChange={(e) => setTyped({ ...typed, secret: e.target.value })} /></label>
              </div>
            </>
          )}
          <div role="status">
            {signing && <p className="ax-note">{t('automations.access.signingIn')}{signing.page && <> {t('mcp.oauth.blocked')} <a href={signing.page} target="_blank" rel="noreferrer">{t('mcp.oauth.open')}</a></>}</p>}
            {value.tokens && !signing && <p className="au-ok">{t('automations.access.signedIn')}</p>}
          </div>
          {signing
            ? <button type="button" className="cv-btn" onClick={cancel}>{t('apiTester.cancel')}</button>
            : <button type="button" className="cv-btn" disabled={typed.needed && !typed.id.trim()} onClick={signIn}>{t('automations.access.signInButton', { host })}</button>}
          {error && (error.code === 'noRefresh'
            ? <p className="cv-banner cv-banner--error" role="alert">{t('automations.access.noRefresh', { host })}</p>
            : <Failure error={error} host={host} />)}
        </div>
      )}
      {!['none', 'keep'].includes(value.type) && <p className="ax-note">{t('automations.access.note')}</p>}
    </fieldset>
  )
}

export default Access
