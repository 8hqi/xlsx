"use client";

import React, { useCallback, useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { useTranslation } from 'react-i18next'
import AutomationForm from './AutomationForm'
import AutomationItem from './AutomationItem'
import { call } from './call'
import '../Converter/converter.css'
import '../field.css'
import '../field-app.css'
import '../ApiTester/api-tester.css'
import '../ApiToExcel/api-to-excel.css'
import '../Mcp/mcp.css'
import './automations.css'

const PROBLEMS = ['tooManyAttempts', 'notAvailable', 'notFound', 'running', 'notConfirmed', 'mailFailed']
const POLL_MS = 3000

/** Asks for the link that proves the address: nothing is sent to an address nobody confirmed. */
const ConfirmAddress = ({ email, sent, busy, onSend }) => {
  const { t } = useTranslation()
  return (
    <section className="cv-panel au-panel" aria-labelledby="au-confirm">
      <h2 className="cv-panel__title" id="au-confirm">{t('automations.notConfirmed.title')}</h2>
      <p>{t('automations.notConfirmed.text', { email })}</p>
      <p role="status" className={sent ? 'au-ok' : undefined}>{sent && t('automations.notConfirmed.sent', { email })}</p>
      <button type="button" className="cv-btn cv-btn--primary" disabled={busy} onClick={onSend}>
        {t(sent ? 'automations.notConfirmed.again' : 'automations.notConfirmed.send')}
      </button>
    </section>
  )
}

const Automations = () => {
  const { t, i18n } = useTranslation()
  const [data, setData] = useState(null)
  const [loadError, setLoadError] = useState(false)
  const [form, setForm] = useState(null) // 'new' or the update being changed
  const [message, setMessage] = useState(null) // { kind: 'ok' | 'error', text }
  const [busy, setBusy] = useState(false)
  const [linkSent, setLinkSent] = useState(false)
  const heading = useRef(null)

  const load = useCallback(async () => {
    const r = await call('/api/automations')
    if (r.status === 401) window.location.href = '/login?sign-in&next=%2Fautomations'
    else if (r.ok) { setData(r.data); setLoadError(false) }
    // a missed refresh leaves the list as it was
    else setData((d) => { if (!d) setLoadError(true); return d })
  }, [])

  // also when coming back from the mailbox, once the address is confirmed
  useEffect(() => {
    load()
    window.addEventListener('focus', load)
    return () => window.removeEventListener('focus', load)
  }, [load])
  const running = data?.automations.some((a) => a.running)
  // "running" is only said while it is true: the list tells the end
  const shown = message?.kind === 'ok' && !running ? null : message
  useEffect(() => {
    if (!running) return undefined
    const timer = setInterval(load, POLL_MS)
    return () => clearInterval(timer)
  }, [running, load])

  const say = (r) => setMessage({ kind: 'error', text: t(PROBLEMS.includes(r.data.code) ? `automations.problems.${r.data.code}` : 'automations.failed') })

  const sendLink = async () => {
    setBusy(true)
    const r = await call('/api/automations/confirmation', 'POST', { language: i18n.language.split('-')[0] })
    setBusy(false)
    if (!r.ok) return say(r)
    setMessage(null)
    if (r.data.confirmed) load()
    else setLinkSent(true)
  }

  const act = async (what, item) => {
    const url = `/api/automations/${item.id}`
    setBusy(true)
    setMessage(null)
    const r = what === 'delete' ? await call(url, 'DELETE')
      : what === 'run' ? await call(`${url}/run`, 'POST')
        : await call(url, 'PATCH', { status: what === 'pause' ? 'paused' : 'active' })
    setBusy(false)
    if (!r.ok) say(r)
    else if (what === 'run') setMessage({ kind: 'ok', text: t('automations.list.started') })
    if (what === 'delete') { if (form?.id === item.id) setForm(null); heading.current?.focus() }
    load()
  }

  const close = () => { setForm(null); heading.current?.focus() }
  const saved = async () => {
    close()
    setMessage(null)
    await load()
    if (!data.confirmed && !linkSent) sendLink()
  }

  if (loadError) return <main className="field cv cv--field au"><p className="cv-banner cv-banner--error" role="alert">{t('automations.loadError')}</p></main>
  if (!data) return <main className="field cv cv--field au"><p className="field-loading" role="status">{t('loading')}</p></main>

  const { available, missing, confirmed, automations, recipes, max, email } = data
  const full = automations.length >= max

  return (
    <main className="field cv cv--field at ax au">
      <h1 className="field-title ax-title">{t('automations.title')}</h1>
      <p className="field-text">{t('automations.text')}</p>

      {!available && (
        <div className="cv-banner">
          <p>{t('automations.off')}</p>
          {missing && <p><bdi>{t('automations.missing', { names: missing.join(', ') })}</bdi></p>}
        </div>
      )}
      {available && !confirmed && <ConfirmAddress email={email} sent={linkSent} busy={busy} onSend={sendLink} />}
      <div role={shown?.kind === 'error' ? 'alert' : 'status'}>
        {shown && <p className={`cv-banner cv-banner--${shown.kind}`}>{shown.text}</p>}
      </div>

      {(available || automations.length > 0) && (
        <section className="cv-panel au-panel" aria-labelledby="au-list">
          <h2 className="cv-panel__title" id="au-list" ref={heading} tabIndex={-1}>{t('automations.list.title')}</h2>
          {automations.length === 0
            ? <p>{t('automations.list.empty')}</p>
            : <ul className="au-list">
              {automations.map((item) => (
                <AutomationItem key={item.id} item={item} confirmed={confirmed} available={available} busy={busy} onAction={act} onEdit={setForm} />
              ))}
            </ul>}
          {available && (form
            ? <AutomationForm key={form.id ?? 'new'} recipes={recipes} automation={form === 'new' ? null : form} onSaved={saved} onCancel={close} />
            : recipes.length === 0
              ? <div className="au-start">
                <p>{t('automations.form.noRecipe')}</p>
                <Link className="cv-btn cv-btn--primary" href="/mcp">{t('automations.form.goMcp')}</Link>
              </div>
              : full
                ? <p className="ax-note">{t('automations.form.full', { max })}</p>
                : <button type="button" className="cv-btn cv-btn--primary au-add" onClick={() => { setMessage(null); setForm('new') }}>{t('automations.list.add')}</button>)}
        </section>
      )}
    </main>
  )
}

export default Automations
