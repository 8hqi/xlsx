"use client";

import React, { useEffect } from 'react'
import { useTranslation } from 'react-i18next'
import { sendBack } from '../../utils/mcp/signInWindow'
import '../field.css'

const OauthReturn = () => {
  const { t } = useTranslation()
  useEffect(() => {
    // empty the second time React runs this in development
    if (!window.location.search) return
    sendBack(window.location.search)
    // the code is used once, but has no reason to stay in the history
    window.history.replaceState(null, '', window.location.pathname)
    window.close()
  }, [])
  return (
    <main className="field">
      <h1 className="field-title">{t('mcp.oauth.returnTitle')}</h1>
      <p className="field-text">{t('mcp.oauth.returnText')}</p>
    </main>
  )
}

export default OauthReturn
