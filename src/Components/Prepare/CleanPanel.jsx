"use client";

import React, { useId, useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { AddChoices, Check, ColumnChecks, ColumnSelect, DraftInput, Field, Item, useListFocus } from './parts'
import {
  CASES,
  DATE_ORDERS,
  EVERY_COLUMN_TYPES,
  MASKS,
  MAX_PARTS,
  MAX_STEPS,
  MAX_TEXT,
  PHONE_COUNTRIES,
  STEP_TYPES,
  columnsBefore,
  newStep,
} from '../../utils/clean'
import './prepare.css'

const SEPARATORS = [[' ', 'space'], [',', 'comma'], [';', 'semicolon'], ['-', 'dash'], ['/', 'slash'], ['\n', 'line']]

/** "Maroc (+212)", in the language of the page and sorted in it. */
const countryOptions = (language) => {
  let names = null
  try { names = new Intl.DisplayNames([language], { type: 'region' }) } catch { /* old browser: the codes are shown */ }
  return PHONE_COUNTRIES
    // the marks keep "+212" readable in a right to left page
    .map(({ code, region }) => ({ code, label: `${names?.of(region) ?? region} (\u200E+${code}\u200E)` }))
    .sort((a, b) => a.label.localeCompare(b.label, language))
}

const Options = ({ step, set }) => {
  const { t, i18n } = useTranslation()
  const countries = useMemo(() => (step.type === 'phone' ? countryOptions(i18n.language) : []), [step.type, i18n.language])
  switch (step.type) {
    case 'case':
      return (
        <Field label={t('clean.case.label')}>
          <select className="cv-select" value={step.to} onChange={(e) => set({ to: e.target.value })}>
            {CASES.map((c) => <option key={c} value={c}>{t(`clean.case.${c}`)}</option>)}
          </select>
        </Field>
      )
    case 'replace':
      return (
        <>
          <Field label={t('clean.replace.find')}>
            <DraftInput value={step.find} maxLength={MAX_TEXT} dir="auto" onCommit={(find) => set({ find })} />
          </Field>
          <Field label={t('clean.replace.by')}>
            <DraftInput value={step.replace} maxLength={MAX_TEXT} dir="auto" placeholder={t('clean.replace.nothing')} onCommit={(replace) => set({ replace })} />
          </Field>
          <Check label={t('clean.replace.matchCase')} checked={step.matchCase} onChange={(matchCase) => set({ matchCase })} />
          <Check label={t('clean.replace.wholeCell')} checked={step.wholeCell} onChange={(wholeCell) => set({ wholeCell })} />
        </>
      )
    case 'date':
      return (
        <Field label={t('clean.date.label')}>
          <select className="cv-select" value={step.order} onChange={(e) => set({ order: e.target.value })}>
            {DATE_ORDERS.map((o) => <option key={o} value={o}>{t(`clean.date.${o}`)}</option>)}
          </select>
        </Field>
      )
    case 'phone':
      return (
        <Field label={t('clean.phone.label')}>
          <select className="cv-select" value={step.country} onChange={(e) => set({ country: e.target.value })}>
            {!countries.some((c) => c.code === step.country) && <option value={step.country}>{`\u200E+${step.country}`}</option>}
            {countries.map((c) => <option key={c.code} value={c.code}>{c.label}</option>)}
          </select>
        </Field>
      )
    case 'mask':
      return (
        <Field label={t('clean.mask.label')}>
          <select className="cv-select" value={step.style} onChange={(e) => set({ style: e.target.value })}>
            {MASKS.map((m) => <option key={m} value={m}>{t(`clean.mask.${m}`)}</option>)}
          </select>
        </Field>
      )
    case 'dedupe':
      return <Check label={t('clean.loose')} checked={step.loose} onChange={(loose) => set({ loose })} />
    case 'split': {
      const listed = SEPARATORS.some(([s]) => s === step.separator)
      const setName = (i, name) => set({ into: step.into.map((n, k) => (k === i ? name : n)) })
      return (
        <>
          <Field label={t('clean.split.label')}>
            <select className="cv-select" value={listed ? step.separator : 'other'}
              onChange={(e) => set({ separator: e.target.value === 'other' ? '' : e.target.value })}>
              {SEPARATORS.map(([s, name]) => <option key={name} value={s}>{t(`clean.split.${name}`)}</option>)}
              <option value="other">{t('clean.split.other')}</option>
            </select>
          </Field>
          {!listed && (
            <Field label={t('clean.split.custom')}>
              <DraftInput value={step.separator} maxLength={MAX_TEXT} dir="ltr" onCommit={(separator) => set({ separator })} />
            </Field>
          )}
          <fieldset className="pp-columns pp-parts">
            <legend>{t('clean.split.into')}</legend>
            {step.into.map((name, i) => (
              <DraftInput key={i} value={name} dir="auto" maxLength={200} aria-label={t('clean.split.part', { number: i + 1 })}
                placeholder={step.columns[0] ? `${step.columns[0]} ${i + 1}` : ''} onCommit={(next) => setName(i, next)} />
            ))}
            <span className="pp-parts__tools">
              <button type="button" className="cv-link" disabled={step.into.length >= MAX_PARTS} onClick={() => set({ into: [...step.into, ''] })}>
                {t('clean.split.more')}
              </button>
              <button type="button" className="cv-link" disabled={step.into.length <= 2} onClick={() => set({ into: step.into.slice(0, -1) })}>
                {t('clean.split.less')}
              </button>
            </span>
          </fieldset>
        </>
      )
    }
    default:
      return null
  }
}

/** What the step did: cells changed, rows removed, values left as they were, columns not in the file. */
const Result = ({ step, entry }) => {
  const { t } = useTranslation()
  if (step.columns.length === 0 && !EVERY_COLUMN_TYPES.includes(step.type)) return <p className="pp-result">{t('clean.chooseFirst')}</p>
  if (step.type === 'replace' && step.find === '') return <p className="pp-result">{t('clean.replace.empty')}</p>
  if (step.type === 'split' && step.separator === '') return <p className="pp-result">{t('clean.split.empty')}</p>
  if (!entry) return null
  const { changed, removed, failed, missing } = entry
  const names = missing.join(', ')
  const idle = changed === 0 && removed === 0 && failed === 0
  return (
    <>
      {(!idle || missing.length === 0) && <p className="pp-result">
        {changed > 0 && <span>{step.type === 'split' ? t('clean.result.split', { count: changed }) : t('clean.result.changed', { count: changed })}</span>}
        {removed > 0 && <span>{t('clean.result.removed', { count: removed })}</span>}
        {failed > 0 && <span className="is-warning">{t(`clean.failed.${step.type}`, { count: failed })}</span>}
        {idle && <span>{t('clean.result.none')}</span>}
      </p>}
      {missing.length > 0 && (
        // personal data that was expected to be hidden and is not: this one must not be missed
        <p className="cv-field-error" role={step.type === 'mask' ? 'alert' : undefined}>
          {t('clean.missing', { count: missing.length, names })}
          {step.type === 'mask' && <> {t('clean.missingMask')}</>}
          {step.type === 'dedupe' && <> {t('clean.missingDedupe')}</>}
        </p>
      )}
    </>
  )
}

/**
 * The cleaning steps of a sheet.
 * baseColumns: the columns of the file; columns: those after every step; report: from applySteps (clean.js).
 */
const CleanPanel = ({ columns, baseColumns = columns, steps, report, onChange }) => {
  const { t } = useTranslation()
  const id = useId()
  const { list, add, focusItem, focusAdd } = useListFocus(steps)
  const entries = useMemo(() => new Map((report ?? []).map((r) => [r.id, r])), [report])

  const set = (step, patch) => onChange(steps.map((s) => (s.id === step.id ? { ...s, ...patch } : s)))
  const move = (index, by) => {
    const next = [...steps]
    next.splice(index + by, 0, ...next.splice(index, 1))
    onChange(next)
  }

  return (
    <section className="cv-panel pp" aria-labelledby={`${id}-title`}>
      <div className="cv-panel__head">
        <h2 className="cv-panel__title" id={`${id}-title`}>{t('clean.title')}</h2>
      </div>
      <div className="pp-body">
        <p className="pp-intro">{t('clean.intro')}</p>
        {steps.length > 0 && (
          <ol className="pp-list" ref={list}>
            {steps.map((step, i) => {
              const available = columnsBefore(baseColumns, steps, step.id)
              return (
                <Item key={step.id} id={step.id} title={t(`clean.types.${step.type}.title`)} hint={t(`clean.types.${step.type}.hint`)}
                  on={step.on} onToggle={(on) => set(step, { on })} index={i} count={steps.length} onMove={(by) => move(i, by)}
                  onRemove={() => { focusAdd(); onChange(steps.filter((s) => s.id !== step.id)) }}>
                  <div className="pp-options">
                    {step.type === 'split'
                      ? <ColumnSelect label={t('clean.column')} columns={available} value={step.columns[0] ?? ''} onChange={(name) => set(step, { columns: [name] })} />
                      : <ColumnChecks label={t(step.type === 'dedupe' ? 'clean.compare' : 'clean.columns')} columns={available} value={step.columns}
                        onChange={(names) => set(step, { columns: names })}
                        every={EVERY_COLUMN_TYPES.includes(step.type) && t(step.type === 'dedupe' ? 'clean.wholeRow' : 'clean.every')} />}
                    <Options step={step} set={(patch) => set(step, patch)} />
                  </div>
                  <Result step={step} entry={entries.get(step.id)} />
                </Item>
              )
            })}
          </ol>
        )}
        <AddChoices label={t('clean.add')} buttonRef={add} full={steps.length >= MAX_STEPS && t('clean.full', { max: MAX_STEPS })}
          choices={STEP_TYPES.map((type) => ({ type, title: t(`clean.types.${type}.title`), hint: t(`clean.types.${type}.hint`) }))}
          onAdd={(type) => {
            const step = newStep(type)
            focusItem(step.id)
            onChange([...steps, step])
          }} />
      </div>
    </section>
  )
}

export default CleanPanel
