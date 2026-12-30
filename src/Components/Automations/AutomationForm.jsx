"use client";

import React, { useEffect, useId, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import Access, { NO_ACCESS, accessToSend } from './Access'
import { call, hostOf } from './call'
import { hourText, weekDays } from './dates'

const PROBLEMS = ['invalidData', 'invalidAccess', 'noRecipe', 'tooMany', 'tooManyAttempts', 'notAvailable', 'notFound']

/** Makes an update from one of the saved recipes, or changes `automation`. */
const AutomationForm = ({ recipes, automation, onSaved, onCancel }) => {
  const { t, i18n } = useTranslation()
  const id = useId()
  const [recipeId, setRecipeId] = useState(recipes[0]?.id)
  const [format, setFormat] = useState(automation?.format ?? 'xlsx')
  const [hour, setHour] = useState(automation?.hour ?? 8)
  const [days, setDays] = useState(automation?.days ?? [0, 1, 2, 3, 4, 5, 6])
  const [access, setAccess] = useState(automation ? { ...NO_ACCESS, type: 'keep' } : NO_ACCESS)
  const [challenge, setChallenge] = useState(undefined)
  const [error, setError] = useState(null) // { text, detail? }
  const [busy, setBusy] = useState(false)
  const title = useRef(null)
  const alert = useRef(null)
  const recipe = automation ?? recipes.find((r) => r.id === recipeId)
  const host = hostOf(recipe.url)
  // the update stays on the clock it was made on
  const zone = automation?.timeZone ?? Intl.DateTimeFormat().resolvedOptions().timeZone
  const week = useMemo(() => weekDays(i18n.language), [i18n.language])

  useEffect(() => { title.current?.focus() }, [])
  useEffect(() => { if (error) alert.current?.focus() }, [error])

  const chooseRecipe = (e) => {
    const next = recipes.find((r) => r.id === Number(e.target.value))
    // a key is for one server
    if (hostOf(next.url) !== host) { setAccess(NO_ACCESS); setChallenge(undefined) }
    setRecipeId(next.id)
    setError(null)
  }

  const submit = async (e) => {
    e.preventDefault()
    const given = accessToSend(access)
    if (days.length === 0) return setError({ text: t('automations.problems.invalidData') })
    if (given === null) return setError({ text: t('automations.problems.invalidAccess') })
    setBusy(true)
    setError(null)
    const body = { format, hour, days, timeZone: zone, language: i18n.language.split('-')[0], ...(given && { access: given }) }
    const r = automation
      ? await call(`/api/automations/${automation.id}`, 'PATCH', body)
      : await call('/api/automations', 'POST', { ...body, recipeId })
    setBusy(false)
    if (r.ok) return onSaved(r.data.automation)
    const { code, error: refused } = r.data
    if (code === 'refused') {
      if (r.data.challenge) setChallenge(r.data.challenge)
      setError({ text: t(`automations.errors.${refused.code}`, { host, defaultValue: t('automations.failed') }), detail: refused.detail })
    } else setError({ text: t(PROBLEMS.includes(code) ? `automations.problems.${code}` : 'automations.failed') })
  }

  return (
    <form className="au-form" onSubmit={submit} aria-labelledby={`${id}-title`} noValidate>
      <h3 className="au-form__title" id={`${id}-title`} ref={title} tabIndex={-1}>
        {automation ? t('automations.form.editTitle', { name: automation.name }) : t('automations.form.title')}
      </h3>
      <div className="ax-fields">
        {!automation && (
          <label className="at-field"><span>{t('automations.form.recipe')}</span>
            <select className="cv-select" value={recipeId} onChange={chooseRecipe} disabled={busy}>
              {recipes.map((r) => <option key={r.id} value={r.id}>{`${r.name} (${hostOf(r.url)})`}</option>)}
            </select></label>
        )}
        <label className="at-field"><span>{t('automations.form.format')}</span>
          <select className="cv-select" value={format} onChange={(e) => setFormat(e.target.value)} disabled={busy}>
            <option value="xlsx">Excel (.xlsx)</option>
            <option value="csv">CSV (.csv)</option>
          </select></label>
        <label className="at-field"><span>{t('automations.form.hour')}</span>
          <select className="cv-select" value={hour} onChange={(e) => setHour(Number(e.target.value))} disabled={busy} aria-describedby={`${id}-zone`}>
            {Array.from({ length: 24 }, (_, h) => <option key={h} value={h}>{hourText(h, i18n.language)}</option>)}
          </select></label>
      </div>
      <p className="ax-note" id={`${id}-zone`}>{t('automations.form.zone', { zone })}</p>

      <fieldset className="au-days" disabled={busy}>
        <legend className="au-legend">{t('automations.form.days')}</legend>
        {week.map(({ value, short, long }) => (
          <label key={value} className="au-day" title={long}>
            <input type="checkbox" className="visually-hidden" checked={days.includes(value)} aria-label={long}
              onChange={(e) => { setError(null); setDays(e.target.checked ? [...days, value].sort() : days.filter((d) => d !== value)) }} />
            <span aria-hidden="true">{short}</span>
          </label>
        ))}
      </fieldset>

      <Access key={host} url={recipe.url} value={access} challenge={challenge} canKeep={Boolean(automation)} disabled={busy}
        onChange={(next) => { setError(null); setAccess(next) }} />

      <p className="ax-note">{t('automations.form.readOnly')}</p>
      {error && (
        <div className="cv-banner cv-banner--error" role="alert" ref={alert} tabIndex={-1}>
          <p>{error.text}</p>
          {error.detail && <p className="au-said"><bdi>{t('automations.list.said', { detail: error.detail })}</bdi></p>}
        </div>
      )}
      <div className="au-actions">
        <button type="submit" className="cv-btn cv-btn--primary" disabled={busy}>{t(automation ? 'automations.form.save' : 'automations.form.submit')}</button>
        {onCancel && <button type="button" className="cv-btn" onClick={onCancel} disabled={busy}>{t('apiTester.cancel')}</button>}
        <span role="status" className="ax-note">{busy && t('automations.form.checking', { host })}</span>
      </div>
    </form>
  )
}

export default AutomationForm
