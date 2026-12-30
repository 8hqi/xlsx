"use client";

import React, { useEffect, useId, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { shareLink } from '../../utils/sharedStructure'
import './share.css'

export const LinkIcon = () => (
  <svg viewBox="0 0 16 16" width={16} height={16} aria-hidden="true" focusable="false"
    fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
    <path d="M6.5 9.5a2.5 2.5 0 003.6 0l2.6-2.6a2.5 2.5 0 00-3.6-3.6L8.2 4.2" />
    <path d="M9.5 6.5a2.5 2.5 0 00-3.6 0L3.3 9.1a2.5 2.5 0 003.6 3.6l.9-.9" />
  </svg>
)

/**
 * Link of a saved structure: create it, copy it, stop sharing.
 * onToken(token | null) after a change; onSignedOut when the session has ended.
 */
const ShareLink = ({ kind, mapping, onToken, onSignedOut }) => {
  const { t } = useTranslation()
  const id = useId()
  const link = useRef(null)
  const create = useRef(null)
  const cancel = useRef(null)
  const [busy, setBusy] = useState(false)
  const [stopping, setStopping] = useState(false)
  const [message, setMessage] = useState(null) // { error?: boolean, text }
  const token = mapping.shareToken

  // the button just used is gone: the focus goes to what replaced it, not back to the top of the page
  const mounted = useRef(false)
  useEffect(() => {
    if (!mounted.current) { mounted.current = true; return }
    if (stopping) cancel.current?.focus()
    else if (token) link.current?.focus() // which selects it
    else create.current?.focus()
  }, [token, stopping])

  const call = async (method) => {
    setBusy(true)
    setMessage(null)
    try {
      const r = await fetch(`/api/mappings/${mapping.id}/share`, { method })
      if (r.status === 401) return onSignedOut()
      if (!r.ok) throw new Error()
      onToken(method === 'POST' ? (await r.json()).shareToken : null)
      setStopping(false)
      if (method === 'DELETE') setMessage({ text: t('share.stopped') })
    } catch {
      setMessage({ error: true, text: t(method === 'POST' ? 'share.errors.create' : 'share.errors.stop') })
    } finally {
      setBusy(false)
    }
  }

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link.current.value)
      setMessage({ text: t('share.copied') })
    } catch {
      // no access to the clipboard: the link is selected, ready for the keyboard
      link.current.focus()
      link.current.select()
      setMessage({ error: true, text: t('share.errors.copy') })
    }
  }

  return (
    <div className="sh-panel" role="group" aria-label={t('share.shareNamed', { name: mapping.name })}>
      <p className="cv-pop__text" id={`${id}-note`}>{t('share.note')}</p>

      {!token
        ? <button ref={create} type="button" className="cv-btn cv-btn--primary cv-btn--small sh-panel__create"
          aria-describedby={`${id}-note`} onClick={() => call('POST')} disabled={busy}>{t('share.create')}</button>
        : <>
          <label htmlFor={`${id}-link`} className="visually-hidden">{t('share.link')}</label>
          <div className="sh-panel__link">
            <input ref={link} id={`${id}-link`} className="cv-input cv-input--key" readOnly dir="ltr"
              value={shareLink(window.location.origin, kind, token)} onFocus={(e) => e.target.select()} />
            <button type="button" className="cv-btn cv-btn--primary cv-btn--small" onClick={copy}>{t('share.copy')}</button>
          </div>
          {!stopping
            ? <button type="button" className="cv-link sh-panel__stop" onClick={() => { setStopping(true); setMessage(null) }}>{t('share.stop')}</button>
            : <div className="cv-pop__status is-confirm">
              <span>{t('share.stopQuestion')}</span>
              <span className="cv-pop__confirm">
                <button type="button" className="cv-btn cv-btn--small cv-btn--danger" onClick={() => call('DELETE')} disabled={busy}>{t('share.stop')}</button>
                <button ref={cancel} type="button" className="cv-btn cv-btn--small" onClick={() => setStopping(false)}>{t('apiTester.cancel')}</button>
              </span>
            </div>}
        </>}

      {message && <p className={`cv-pop__status ${message.error ? 'is-error' : 'is-ok'}`} role={message.error ? 'alert' : 'status'}>{message.text}</p>}
    </div>
  )
}

export default ShareLink
