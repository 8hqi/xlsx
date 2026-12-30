"use client";

import React, { useId, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { isReadOnly } from '../../utils/mcp/extract'

const SEARCH_FROM = 8

/** The tools and resources of the server: one is chosen. */
export const SourceList = ({ sources, selected, onSelect, disabled }) => {
  const { t } = useTranslation()
  const [search, setSearch] = useState('')
  const wanted = search.trim().toLowerCase()
  const shown = sources.filter(({ title, name, description }) => !wanted || `${title} ${name} ${description}`.toLowerCase().includes(wanted))
  return (
    <>
      {sources.length > SEARCH_FROM && (
        <input type="search" className="cv-input mc-search" value={search} aria-label={t('mcp.source.search')} placeholder={t('mcp.source.search')}
          onChange={(e) => setSearch(e.target.value)} />
      )}
      <ul className="mc-sources" aria-label={t('mcp.steps.source')}>
        {shown.map((source) => (
          <li key={source.id}>
            <button type="button" className={`mc-source${selected?.id === source.id ? ' is-on' : ''}`} aria-pressed={selected?.id === source.id}
              disabled={disabled} onClick={() => onSelect(source)}>
              <span className="mc-source__head">
                <strong><bdi>{source.title}</bdi></strong>
                <span className="mc-source__kind">
                  {source.kind === 'resource' ? t('mcp.source.resource') : t(isReadOnly(source.tool) ? 'mcp.source.readOnly' : 'mcp.source.mayWrite')}
                </span>
              </span>
              {source.description && <span className="mc-source__text"><bdi>{source.description}</bdi></span>}
            </button>
          </li>
        ))}
      </ul>
      {shown.length === 0 && <p className="ax-note">{t('mcp.source.none')}</p>}
    </>
  )
}

const Field = ({ field, value, error, onChange }) => {
  const { t } = useTranslation()
  const id = useId()
  const { name, kind, required, description, options } = field
  const props = {
    id, value, 'aria-invalid': error ? true : undefined, 'aria-describedby': `${id}-help`, 'data-field': name, onChange: (e) => onChange(e.target.value),
  }
  return (
    <div className={`at-field mc-field${kind === 'json' ? ' mc-field--wide' : ''}`}>
      <label htmlFor={id}><bdi>{name}</bdi>{required && <span className="mc-required"> {t('mcp.args.required')}</span>}</label>
      {kind === 'choice' || kind === 'boolean'
        ? <select className="cv-select" {...props}>
          <option value="">{t('mcp.args.unset')}</option>
          {kind === 'boolean'
            ? ['true', 'false'].map((v) => <option key={v} value={v}>{t(`mcp.args.${v}`)}</option>)
            : options.map((v) => <option key={JSON.stringify(v)} value={JSON.stringify(v)}>{String(v)}</option>)}
        </select>
        : kind === 'json'
          ? <textarea className="cv-input mc-json" rows={2} dir="ltr" spellCheck="false" placeholder='["…"]' {...props} />
          : <input className="cv-input" dir="auto" autoComplete="off" inputMode={kind === 'text' ? undefined : 'decimal'} {...props} />}
      <span id={`${id}-help`}>
        {error && <span className="cv-field-error" role="alert">{t(`mcp.args.errors.${error}`)}</span>}
        {description && <span className="mc-help"><bdi>{description}</bdi></span>}
      </span>
    </div>
  )
}

/** The arguments of the chosen tool, and the button that runs it. */
export const Arguments = ({ source, fields, values, errors, busy, onChange, onRun }) => {
  const { t } = useTranslation()
  const [agreed, setAgreed] = useState(false)
  const careful = source.kind === 'tool' && !isReadOnly(source.tool)
  return (
    <form className="mc-args" noValidate onSubmit={(e) => { e.preventDefault(); if (!busy && (!careful || agreed)) onRun() }}>
      {fields.length > 0 && (
        <fieldset className="ax-fields mc-fields" disabled={busy}>
          <legend className="visually-hidden">{t('mcp.args.title')}</legend>
          {fields.map((field) => (
            <Field key={field.name} field={field} value={values[field.name] ?? ''} error={errors[field.name]} onChange={(v) => onChange(field.name, v)} />
          ))}
        </fieldset>
      )}
      {careful && (
        <label className="mc-agree">
          <input type="checkbox" className="cv-check" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} />
          <span>{t(source.tool.annotations?.readOnlyHint === false ? 'mcp.args.agreeWrites' : 'mcp.args.agreeUnknown')}</span>
        </label>
      )}
      <button type="submit" className="cv-btn cv-btn--primary mc-go" disabled={busy || (careful && !agreed)}>{t('mcp.args.run')}</button>
    </form>
  )
}
