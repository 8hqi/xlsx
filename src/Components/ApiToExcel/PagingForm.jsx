"use client";

import React from 'react'
import { useTranslation } from 'react-i18next'
import { formatPath, parsePath } from '../../utils/fetchPages'

const MAX_PAGES = 1000
const TYPES = ['none', 'page', 'offset', 'cursor', 'link']
const DEFAULTS = {
  none: {},
  page: { param: 'page', start: '1' },
  offset: { param: 'offset', start: '0' },
  cursor: { param: 'cursor', path: '' },
  link: { path: '' },
}

/** Paging (fetchPages.js) -> what the form shows, all text. */
export const pagingToForm = (paging) => ({
  type: paging.type,
  param: paging.param ?? '',
  start: String(paging.start ?? ''),
  path: paging.path ? formatPath(paging.path) : '',
})

export const formToPaging = ({ type, param, start, path }) => {
  if (type === 'page' || type === 'offset') return { type, param: param.trim(), start: Number(start) }
  if (type === 'cursor') return { type, param: param.trim(), path: parsePath(path) }
  if (type === 'link') return { type, path: path.trim() ? parsePath(path) : null }
  return { type: 'none' }
}

/** { field: code } of what can't be used, in the order of the form */
export const pagingErrors = ({ type, param, start, path, maxPages }) => {
  const errors = {}
  const numbered = type === 'page' || type === 'offset'
  if ((numbered || type === 'cursor') && !param.trim()) errors.param = 'param'
  if (numbered && !/^\d{1,9}$/.test(start.trim())) errors.start = 'start'
  if (type === 'cursor' && !path.trim()) errors.path = 'path'
  if (type !== 'none' && !(/^\d+$/.test(maxPages.trim()) && Number(maxPages) >= 1 && Number(maxPages) <= MAX_PAGES)) errors.maxPages = 'maxPages'
  return errors
}

const PagingForm = ({ id, first, form, errors, disabled, onList, onChange, onSubmit }) => {
  const { t } = useTranslation()
  const { lists, list, total, guess } = first
  const { type } = form
  const numbered = type === 'page' || type === 'offset'

  const field = (name, label, props = {}) => (
    <label className="at-field">
      <span>{label}</span>
      <input className="cv-input cv-input--key" data-field={name} value={form[name]} dir="ltr" spellCheck="false" autoComplete="off"
        aria-invalid={errors[name] ? true : undefined} aria-describedby={errors[name] ? `${id}-${name}` : undefined}
        onChange={(e) => onChange({ [name]: e.target.value })} {...props} />
      {errors[name] && <span className="cv-field-error" id={`${id}-${name}`} role="alert">{t(`apiToExcel.errors.${errors[name]}`, { max: MAX_PAGES })}</span>}
    </label>
  )

  return (
    <form id={id} className="cv-panel ax-paging" noValidate onSubmit={(e) => { e.preventDefault(); onSubmit() }}>
      <header className="cv-panel__head">
        <h2 className="cv-panel__title">{t('apiToExcel.paging.title')}</h2>
      </header>
      <fieldset className="ax-paging__body" disabled={disabled}>
        <legend className="visually-hidden">{t('apiToExcel.paging.title')}</legend>
        <p role="status">
          {t('apiToExcel.paging.found', { count: list.count })}{' '}
          {total !== null && t('apiToExcel.paging.total', { total: total.toLocaleString() })}
        </p>

        <div className="ax-fields">
          {lists.length > 1 && (
            <label className="at-field">
              <span>{t('apiToExcel.paging.list')}</span>
              <select className="cv-select" value={lists.indexOf(list)} onChange={(e) => onList(Number(e.target.value))}>
                {lists.map((l, i) => <option key={i} value={i}>{`${formatPath(l.path)} (${l.count})`}</option>)}
              </select>
            </label>
          )}
          <label className="at-field">
            <span>{t('apiToExcel.paging.type')}</span>
            <select className="cv-select" value={type} onChange={(e) => onChange({ type: e.target.value, param: '', start: '', path: '', ...DEFAULTS[e.target.value] })}>
              {TYPES.map((name) => <option key={name} value={name}>{t(`apiToExcel.paging.types.${name}`)}</option>)}
            </select>
          </label>
          {(numbered || type === 'cursor') && field('param', t('apiToExcel.paging.param'))}
          {numbered && field('start', t('apiToExcel.paging.start'), { inputMode: 'numeric' })}
          {type === 'cursor' && field('path', t('apiToExcel.paging.cursorPath'), { placeholder: 'meta.next_cursor' })}
          {type === 'link' && field('path', t('apiToExcel.paging.linkPath'), { placeholder: 'links.next' })}
          {type !== 'none' && field('maxPages', t('apiToExcel.paging.maxPages'), { inputMode: 'numeric' })}
        </div>

        <p className="ax-note">{t(`apiToExcel.paging.help.${type}`)}</p>
        {guess && numbered && <p className="ax-note ax-note--warn">{t('apiToExcel.paging.guess')}</p>}
        <button type="submit" className="cv-btn cv-btn--primary ax-paging__go">{t('apiToExcel.fetchAll')}</button>
      </fieldset>
    </form>
  )
}

export default PagingForm
