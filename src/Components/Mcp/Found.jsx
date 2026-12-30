"use client";

import React, { useId, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { formatPath } from '../../utils/fetchPages'
import { formToPaging, pagingErrors, pagingToForm } from '../ApiToExcel/PagingForm'

const TYPES = ['none', 'page', 'offset', 'cursor']
const FIRST = { page: '1', offset: '0' }

/**
 * What the first run gave: the list to keep, and how to read its other pages.
 * run: { sources, source, paging, fields }; result: what fetchAll returned, once the pages are read
 */
const Found = ({ run, count, result, busy, onSource, onReadAll }) => {
  const { t } = useTranslation()
  const id = useId()
  const [form, setForm] = useState(() => ({ ...pagingToForm(run.paging), maxPages: '50' }))
  const [errors, setErrors] = useState({})
  const { type } = form
  const change = (patch) => { setForm((f) => ({ ...f, ...patch })); setErrors({}) }

  const submit = (e) => {
    e.preventDefault()
    const found = pagingErrors(form)
    setErrors(found)
    if (Object.keys(found).length === 0) onReadAll(formToPaging(form), Number(form.maxPages))
  }
  const input = (name, label, props) => (
    <label className="at-field">
      <span>{label}</span>
      <input className="cv-input cv-input--key" value={form[name]} dir="ltr" spellCheck="false" autoComplete="off"
        aria-invalid={errors[name] ? true : undefined} onChange={(e) => change({ [name]: e.target.value })} {...props} />
      {errors[name] && <span className="cv-field-error" role="alert">{t(`apiToExcel.errors.${errors[name]}`, { max: 1000 })}</span>}
    </label>
  )
  const notes = result ? [
    result.stopped === 'maxPages' && t('apiToExcel.warnings.maxPages', { count: result.pages }),
    result.stopped === 'maxItems' && t('apiToExcel.warnings.maxItems', { max: result.items.length.toLocaleString() }),
    result.stopped === 'repeated' && t('mcp.found.repeated'),
    result.stopped === 'aborted' && t('mcp.found.aborted'),
  ].filter(Boolean) : []

  return (
    <div className="mc-found">
      <p role="status"><strong>{t('mcp.found.items', { count })}</strong>{result && <> {t('mcp.found.pages', { count: result.pages })}</>}</p>
      {notes.map((note) => <p key={note} className="ax-note ax-note--warn">{note}</p>)}
      <form className="mc-paging" noValidate onSubmit={submit}>
        <fieldset className="ax-fields mc-fields" disabled={busy}>
          <legend className="visually-hidden">{t('apiToExcel.paging.title')}</legend>
          {run.sources.length > 1 && (
            <label className="at-field">
              <span>{t('apiToExcel.paging.list')}</span>
              <select className="cv-select" value={run.sources.indexOf(run.source)} onChange={(e) => onSource(run.sources[Number(e.target.value)])}>
                {run.sources.map((s, i) => <option key={i} value={i}>{s.single ? t('mcp.found.whole') : `${formatPath(s.path)} (${s.count})`}</option>)}
              </select>
            </label>
          )}
          {run.fields.length > 0 && !run.source.single && (
            <label className="at-field">
              <span>{t('apiToExcel.paging.type')}</span>
              <select className="cv-select" value={type} onChange={(e) => change({ type: e.target.value, param: '', path: '', start: FIRST[e.target.value] ?? '' })}>
                {TYPES.map((name) => <option key={name} value={name}>{t(`apiToExcel.paging.types.${name}`)}</option>)}
              </select>
            </label>
          )}
          {type !== 'none' && (
            <>
              <label className="at-field">
                <span>{t('mcp.found.param')}</span>
                <select className="cv-select" value={form.param} aria-invalid={errors.param ? true : undefined} aria-describedby={`${id}-param`}
                  onChange={(e) => change({ param: e.target.value })}>
                  <option value="">…</option>
                  {run.fields.map((f) => <option key={f.name} value={f.name}>{f.name}</option>)}
                </select>
                <span id={`${id}-param`}>{errors.param && <span className="cv-field-error" role="alert">{t('mcp.found.paramNeeded')}</span>}</span>
              </label>
              {type === 'cursor' ? input('path', t('apiToExcel.paging.cursorPath'), { placeholder: 'nextCursor' }) : input('start', t('apiToExcel.paging.start'), { inputMode: 'numeric' })}
              {input('maxPages', t('apiToExcel.paging.maxPages'), { inputMode: 'numeric' })}
            </>
          )}
        </fieldset>
        {type !== 'none' && <button type="submit" className="cv-btn mc-go" disabled={busy}>{t('mcp.found.readAll')}</button>}
      </form>
    </div>
  )
}

export default Found
