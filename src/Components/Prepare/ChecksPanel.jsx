"use client";

import React, { useId, useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { DownloadIcon } from '../Converter/icons'
import { AddChoices, Check, ColumnSelect, DraftInput, Field, Item, useListFocus } from './parts'
import { CHECK_TYPES, MAX_CHECKS, MAX_NOTES, MAX_VALUE, MAX_VALUES, newCheck, suggestChecks } from '../../utils/checks'
import './prepare.css'

const LIMITS = { number: ['min', 'max'], date: ['from', 'to'], length: ['min', 'max'] }

/** What is wrong with a cell that fails this check, as a sentence: "Not a number between 1 and 10." */
export const describeCheck = (t, check) => {
  if (!LIMITS[check.type]) return t(`checks.problem.${check.type}`)
  const [min, max] = LIMITS[check.type].map((k) => check[k])
  const bounds = min !== null && max !== null ? 'Range' : min !== null ? 'Min' : max !== null ? 'Max' : ''
  return t(`checks.problem.${check.type}${bounds}`, { min, max })
}

const Bounds = ({ check, set, type, labels, toValue, ...props }) => {
  const { t } = useTranslation()
  const keys = LIMITS[check.type]
  const [min, max] = keys.map((k) => check[k])
  return (
    <>
      {keys.map((key, i) => (
        <Field key={key} label={labels[i]}>
          <DraftInput type={type} value={check[key] === null ? '' : String(check[key])} onCommit={(text) => set({ [key]: text === '' ? null : toValue(text) })} {...props} />
        </Field>
      ))}
      {min !== null && max !== null && min > max && <p className="cv-field-error pp-wide" role="alert">{t('checks.reversed')}</p>}
    </>
  )
}

const listOf = (text) => [...new Set(text.split('\n').map((v) => v.trim()).filter(Boolean))]

const Options = ({ check, set }) => {
  const { t } = useTranslation()
  switch (check.type) {
    case 'unique':
      return <Check label={t('clean.loose')} checked={check.loose} onChange={(loose) => set({ loose })} />
    case 'number':
      return <Bounds check={check} set={set} type="number" step="any" dir="ltr" toValue={Number} labels={[t('checks.min'), t('checks.max')]} />
    case 'date':
      return <Bounds check={check} set={set} type="date" min="1000-01-01" max="9999-12-31" toValue={(v) => v} labels={[t('checks.from'), t('checks.to')]} />
    case 'length':
      return <Bounds check={check} set={set} type="number" step="1" min="0" dir="ltr" labels={[t('checks.minLength'), t('checks.maxLength')]}
        toValue={(v) => Math.min(1e6, Math.max(0, Math.round(Number(v))))} />
    case 'oneOf':
      return (
        <>
          <Field label={t('checks.values')} wide>
            <DraftInput multiline rows={4} dir="auto" value={check.values.join('\n')} onCommit={(text) => set({ values: listOf(text) })}
              validate={(text) => {
                const values = listOf(text)
                return values.length > MAX_VALUES || values.some((v) => v.length > MAX_VALUE)
                  ? t('checks.tooManyValues', { max: MAX_VALUES, length: MAX_VALUE }) : ''
              }} />
          </Field>
          <Check label={t('clean.loose')} checked={check.loose} onChange={(loose) => set({ loose })} />
        </>
      )
    default:
      return null
  }
}

const Result = ({ check, result }) => {
  const { t } = useTranslation()
  if (check.column === '') return <p className="pp-result">{t('clean.chooseFirst')}</p>
  if (check.type === 'oneOf' && check.values.length === 0) return <p className="pp-result">{t('checks.noValues')}</p>
  if (check.type === 'length' && check.min === null && check.max === null) return <p className="pp-result">{t('checks.noLength')}</p>
  if (result?.missing.some((c) => c.id === check.id)) {
    return <p className="cv-field-error">{t('clean.missing', { count: 1, names: check.column })}</p>
  }
  const count = result?.counts.get(check.id)
  if (count === undefined) return null
  return <p className="pp-result"><span className={count > 0 ? 'is-warning' : 'is-ok'}>{count > 0 ? t('checks.count', { count }) : t('checks.fine')}</span></p>
}

/**
 * The checks of a sheet, run on its cleaned rows. result: from runChecks (checks.js).
 */
const ChecksPanel = ({ columns, rows, checks, result, onChange, onlyProblems, onOnlyProblems, onDownload }) => {
  const { t } = useTranslation()
  const id = useId()
  const { list, add, focusItem, focusAdd } = useListFocus(checks)
  const suggested = useMemo(() => suggestChecks({ columns, rows }), [columns, rows])
  const suggestions = suggested.filter((s) => !checks.some((c) => c.type === s.type && c.column === s.column))
  const bad = result?.badRows.size ?? 0
  const full = checks.length >= MAX_CHECKS

  const set = (check, patch) => onChange(checks.map((c) => (c.id === check.id ? { ...c, ...patch } : c)))
  const append = (check) => {
    focusItem(check.id)
    onChange([...checks, check])
  }

  return (
    <section className="cv-panel pp" aria-labelledby={`${id}-title`}>
      <div className="cv-panel__head">
        <h2 className="cv-panel__title" id={`${id}-title`}>{t('checks.title')}</h2>
        <p className="pp-summary" role="status">
          {(result?.counts.size ?? 0) > 0 && (bad > 0 ? t('checks.badRows', { count: bad, total: rows.length }) : t('checks.allFine'))}
        </p>
      </div>
      <div className="pp-body">
        <p className="pp-intro">{t('checks.intro')}</p>
        {(bad > 0 || onlyProblems) && (
          <div className="pp-problems">
            <Check label={t('checks.only')} checked={onlyProblems} onChange={onOnlyProblems} />
            <button type="button" className="cv-btn cv-btn--small" onClick={onDownload} disabled={bad === 0}>
              <DownloadIcon />{t('checks.download')}
            </button>
            <p className="pp-hint">{t('checks.downloadHint', { max: MAX_NOTES })}</p>
          </div>
        )}
        {suggestions.length > 0 && !full && (
          <div className="pp-suggestions" role="group" aria-labelledby={`${id}-suggested`}>
            <p id={`${id}-suggested`}>{t('checks.suggested')}</p>
            {suggestions.map((s) => (
              <button key={s.id} type="button" className="cv-btn cv-btn--small" onClick={() => append(s)}>
                <span aria-hidden="true">+</span> {t(`checks.types.${s.type}.title`)}: <bdi className="pp-name">{s.column}</bdi>
              </button>
            ))}
          </div>
        )}
        {checks.length > 0 && (
          <ul className="pp-list" ref={list}>
            {checks.map((check) => (
              <Item key={check.id} id={check.id} title={t(`checks.types.${check.type}.title`)} hint={t(`checks.types.${check.type}.hint`)}
                on={check.on} onToggle={(on) => set(check, { on })}
                onRemove={() => { focusAdd(); onChange(checks.filter((c) => c.id !== check.id)) }}>
                <div className="pp-options">
                  <ColumnSelect label={t('clean.column')} columns={columns} value={check.column} onChange={(column) => set(check, { column })} />
                  <Options check={check} set={(patch) => set(check, patch)} />
                </div>
                <Result check={check} result={result} />
              </Item>
            ))}
          </ul>
        )}
        <AddChoices label={t('checks.add')} buttonRef={add} full={full && t('checks.full', { max: MAX_CHECKS })}
          choices={CHECK_TYPES.map((type) => ({ type, title: t(`checks.types.${type}.title`), hint: t(`checks.types.${type}.hint`) }))}
          onAdd={(type) => append(newCheck(type, ''))} />
      </div>
    </section>
  )
}

export default ChecksPanel
