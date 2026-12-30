"use client";

import React, { useCallback, useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { isValidShape } from '../../utils/converter'
import { isValidSteps } from '../../utils/clean'
import { isValidChecks } from '../../utils/checks'
import { fetchStructure, keepToken, readToken } from '../../utils/sharedStructure'
import './share.css'

const VALIDATORS = { isValidShape, isValidSteps, isValidChecks }

const NONE = { status: 'none', name: '', data: null, error: null }
const LOADING = { ...NONE, status: 'loading' }

/**
 * The structure of the link the page was opened with (?structure=token).
 * The token leaves the address bar and stays with the tab, so a reload or a sign in keeps the structure.
 * It is applied to every file opened until dismiss().
 *
 * status: 'none' | 'loading' | 'ready' | 'error'; error: 'gone' | 'busy' | 'invalid' | 'load'
 * pending: the link was just opened and nothing was done with it yet; markApplied() ends that.
 * validators: what checks the parts of the structure (see validateStructure); the same object at every call.
 * Browser only: render it from a page loaded with ssr: false.
 */
export const useSharedStructure = (kind, validators = VALIDATORS) => {
  const [source, setSource] = useState(() => readToken(kind))
  const [state, setState] = useState(source.token === null ? NONE : LOADING)
  const [pending, setPending] = useState(source.fresh)
  const { token } = source

  useEffect(() => {
    if (token === null) return
    keepToken(kind, token)
    const abort = new AbortController()
    fetchStructure(kind, token, validators, { signal: abort.signal }).then((r) => {
      if (abort.signal.aborted) return
      // no use trying these again after a reload
      if (r.error === 'gone' || r.error === 'invalid') keepToken(kind, null)
      setState(r.error ? { ...NONE, status: 'error', error: r.error } : { status: 'ready', name: r.name, data: r.data, error: null })
    }).catch(() => {}) // aborted: the page is gone, or the structure was dismissed
    return () => abort.abort()
  }, [kind, source, token, validators])

  const dismiss = useCallback(() => {
    keepToken(kind, null)
    setSource({ token: null, fresh: false })
    setState(NONE)
    setPending(false)
  }, [kind])
  const retry = useCallback(() => {
    setState(LOADING)
    setSource((s) => ({ ...s })) // a new object runs the effect again
  }, [])
  const markApplied = useCallback(() => setPending(false), [])

  return useMemo(() => ({ ...state, pending, dismiss, retry, markApplied }), [state, pending, dismiss, retry, markApplied])
}

/**
 * State of the shared structure, shown until a file is opened.
 * onApply: only when a file is already open, to apply the structure to it.
 */
export const SharedBanner = ({ shared, onApply, applyLabel, readyText }) => {
  const { t } = useTranslation()
  const { status, name, error, dismiss, retry } = shared
  if (status === 'none') return null
  const failed = status === 'error'
  return (
    <div className={`cv-banner sh-banner${failed ? ' cv-banner--error' : status === 'ready' ? ' cv-banner--ok' : ''}`} role={failed ? 'alert' : 'status'}>
      <span className="sh-banner__text">
        {status === 'loading' && t('share.loading')}
        {failed && t(`share.errors.${error}`)}
        {status === 'ready' && (readyText ?? t(onApply ? 'share.readyOpenFile' : 'share.ready', { name }))}
      </span>
      <span className="sh-banner__actions">
        {status === 'ready' && onApply && <button type="button" className="cv-btn cv-btn--small" onClick={onApply}>{applyLabel ?? t('share.applyNow')}</button>}
        {(error === 'load' || error === 'busy') && <button type="button" className="cv-link" onClick={retry}>{t('share.retry')}</button>}
        <button type="button" className="cv-link" onClick={dismiss}>{t('mappings.dismiss')}</button>
      </span>
    </div>
  )
}
