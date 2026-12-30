"use client";

import React, { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { MAX_CELLS, MAX_FAKE_ROWS, MAX_FILE, MAX_ROWS } from '../../lib/mcpServer/limits'
import '../Converter/converter.css'
import '../field.css'
import '../field-app.css'
import '../ApiToExcel/api-to-excel.css'
import '../DbLoad/dbload.css'
import './mcp-server.css'

// the names of src/lib/mcpServer/tools.js, which cannot be loaded in a browser
export const TOOL_NAMES = ['excel_to_json', 'json_to_excel', 'compare_tables', 'fake_data', 'sql_script']
const CONNECTORS = 'https://claude.ai/customize/connectors'
const LOCAL = /^https?:\/\/(localhost|127\.\d+\.\d+\.\d+|\[::1\])(:|$)/

/** Text to copy, on one line that scrolls or as written. */
const Copyable = ({ text, label, strong = false }) => {
  const { t } = useTranslation()
  const [state, setState] = useState(null) // copied | failed
  useEffect(() => {
    if (!state) return
    const timer = setTimeout(() => setState(null), 3000)
    return () => clearTimeout(timer)
  }, [state])
  const copy = () => Promise.resolve().then(() => navigator.clipboard.writeText(text)).then(() => setState('copied'), () => setState('failed'))

  return (
    <div className="ms-copy">
      <pre className="ms-copy__text" dir="ltr" tabIndex={0} role="group" aria-label={label}><code>{text}</code></pre>
      <button type="button" className={`cv-btn ${strong ? 'cv-btn--primary' : ''}`} onClick={copy} aria-label={`${t('common.copy')} - ${label}`}>
        {state === 'copied' ? t('common.copied') : t('common.copy')}
      </button>
      <p className={state === 'failed' ? 'ax-note ms-copy__note' : 'visually-hidden'} role="status">
        {state === 'copied' && t('common.copied')}
        {state === 'failed' && t('mcpServer.copyFailed')}
      </p>
    </div>
  )
}

const Step = ({ id, title, children }) => (
  <section className="db-step" aria-labelledby={id}>
    <h2 className="db-step__title" id={id}>{title}</h2>
    {children}
  </section>
)

const McpServer = ({ origin }) => {
  const { t, i18n } = useTranslation()
  const url = `${origin}/api/mcp`
  // the same digits on the server and in the browser
  const number = (n) => new Intl.NumberFormat(`${i18n.resolvedLanguage ?? 'en'}-u-nu-latn`).format(n)
  const config = JSON.stringify({ mcpServers: { xlsx: { type: 'http', url } } }, null, 2)

  return (
    <main className="field cv cv--field ax ms">
      <h1 className="field-title ax-title">{t('mcpServer.title')}</h1>
      <p className="field-text">{t('mcpServer.text')}</p>

      <section className="field-card ms-address" aria-labelledby="ms-address">
        <h2 className="ax-empty__title" id="ms-address">{t('mcpServer.address')}</h2>
        <Copyable text={url} label={t('mcpServer.address')} strong />
        <p className="ax-note">{t('mcpServer.free')}</p>
        {LOCAL.test(origin) && <p className="cv-banner">{t('mcpServer.local')}</p>}
      </section>

      <div className="cv-panel ms-steps">
        <Step id="ms-claude" title={t('mcpServer.claude.title')}>
          <ol className="ms-list">
            <li><a className="cv-link" href={CONNECTORS} target="_blank" rel="noreferrer">{t('mcpServer.claude.open')}</a></li>
            <li>{t('mcpServer.claude.add')}</li>
            <li>{t('mcpServer.claude.signIn')}</li>
            <li>{t('mcpServer.claude.use')}</li>
          </ol>
          <p className="ax-note">{t('mcpServer.claude.plans')}</p>
        </Step>
        <Step id="ms-code" title={t('mcpServer.code.title')}>
          <p>{t('mcpServer.code.run')}</p>
          <Copyable text={`claude mcp add --transport http xlsx ${url}`} label={t('mcpServer.code.command')} />
          <p className="ax-note">{t('mcpServer.code.scope')}</p>
        </Step>
        <Step id="ms-other" title={t('mcpServer.other.title')}>
          <p>{t('mcpServer.other.text')}</p>
          <Copyable text={config} label={t('mcpServer.other.config')} />
          <p className="ax-note">{t('mcpServer.other.note')}</p>
        </Step>
      </div>

      <section className="field-card" aria-labelledby="ms-tools">
        <h2 className="ax-empty__title" id="ms-tools">{t('mcpServer.tools.title')}</h2>
        <p className="ms-lead">{t('mcpServer.tools.text')}</p>
        <ul className="ms-tools">
          {TOOL_NAMES.map((name) => (
            <li key={name} className="ms-tool">
              <h3 className="ms-tool__title">{t(`mcpServer.tools.${name}.title`)}</h3>
              <code className="ms-tool__name" dir="ltr">{name}</code>
              <p>{t(`mcpServer.tools.${name}.text`)}</p>
              <p className="ms-tool__ask"><span>{t('mcpServer.tools.example')}</span> <q>{t(`mcpServer.tools.${name}.ask`)}</q></p>
            </li>
          ))}
        </ul>
      </section>

      <section className="field-card" aria-labelledby="ms-limits">
        <h2 className="ax-empty__title" id="ms-limits">{t('mcpServer.limits.title')}</h2>
        <ul className="ms-list ms-list--limits">
          <li>{t('mcpServer.limits.kept')}</li>
          <li>{t('mcpServer.limits.assistant')}</li>
          <li>{t('mcpServer.limits.file', { size: number(Math.round(MAX_FILE / 1024 / 1024)) })}</li>
          <li>{t('mcpServer.limits.rows', { rows: number(MAX_ROWS), cells: number(MAX_CELLS), fake: number(MAX_FAKE_ROWS) })}</li>
          <li>{t('mcpServer.limits.calls')}</li>
        </ul>
      </section>
    </main>
  )
}

export default McpServer
