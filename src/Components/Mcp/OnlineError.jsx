"use client";

import React from 'react'
import { useTranslation } from 'react-i18next'
import { PG_MAX_BYTES, PG_MAX_ROWS } from '../../utils/mcp/postgres'

/** What went wrong with an online destination. error: { code, field?, row?, message? }, or null */
export const OnlineError = ({ error, children }) => {
  const { t, i18n } = useTranslation()
  if (!error) return null
  const { code, field, row, message } = error
  const text = code === 'connection' ? t(`mcp.online.fields.${field}`)
    : code === 'sql' && row ? t('mcp.write.errors.sql', { row })
      : t(`mcp.online.errors.${code ?? 'failed'}`, { rows: PG_MAX_ROWS.toLocaleString(i18n.language), size: PG_MAX_BYTES / 1024 / 1024 })
  return (
    <div className="cv-banner cv-banner--error" role="alert">
      <p>{text}</p>
      {children}
      {message && message !== code && <pre className="mc-words" dir="ltr">{message}</pre>}
    </div>
  )
}
