"use client";

import React, { useId } from 'react'
import { useTranslation } from 'react-i18next'
import { fromColumn } from '../../utils/mcp/rowCalls'

const SEPARATORS = { ',': 'comma', ';': 'semicolon', '\n': 'line', '|': 'bar', json: 'json' }

const kindOf = ({ kind, shape }) => (kind === 'json' ? shape : kind)

const Fixed = ({ id, field, value, error, onChange }) => {
  const { t } = useTranslation()
  const props = { id, value, 'aria-label': t('excelToMcp.match.fixedFor', { name: field.name }), 'aria-invalid': error ? true : undefined, 'aria-describedby': `${id}-help`, onChange: (e) => onChange(e.target.value) }
  if (field.kind === 'boolean' || field.kind === 'choice') {
    return (
      <select className="cv-select" {...props}>
        <option value="">{t('mcp.args.unset')}</option>
        {field.kind === 'boolean'
          ? ['true', 'false'].map((v) => <option key={v} value={v}>{t(`mcp.args.${v}`)}</option>)
          : field.options.map((v) => <option key={JSON.stringify(v)} value={String(v)}>{String(v)}</option>)}
      </select>
    )
  }
  if (field.kind === 'json' && !field.item) {
    return <textarea className="cv-input mc-json" rows={2} dir="ltr" spellCheck="false" placeholder={field.shape === 'list' ? '["…"]' : '{"…": "…"}'} {...props} />
  }
  return <input className="cv-input" dir="auto" autoComplete="off" inputMode={['number', 'integer'].includes(field.kind) ? 'decimal' : undefined} {...props} />
}

const Argument = ({ field, given, error, table, onChange }) => {
  const { t } = useTranslation()
  const id = useId()
  const { name, required, description, item } = field
  const pick = (value) => {
    if (value === 'none') onChange({ from: 'none' })
    else if (value === 'fixed') onChange({ from: 'fixed', value: '' })
    else onChange(fromColumn(field, Number(value), table))
  }
  return (
    <div className="em-arg">
      <div className="em-arg__name">
        <label htmlFor={id}><bdi>{name}</bdi>{required && <span className="mc-required"> {t('mcp.args.required')}</span>}</label>
        <span className="em-arg__kind">{t(`excelToMcp.kinds.${kindOf(field)}`)}</span>
        {description && <span className="mc-help"><bdi>{description}</bdi></span>}
      </div>
      <div className="em-arg__from">
        <select id={id} className="cv-select" value={given.from === 'column' ? given.column : given.from} aria-describedby={`${id}-help`}
          aria-invalid={error && given.from === 'none' ? true : undefined} onChange={(e) => pick(e.target.value)}>
          <option value="none">{t('excelToMcp.match.none')}</option>
          <option value="fixed">{t('excelToMcp.match.fixed')}</option>
          <optgroup label={t('excelToMcp.match.columns')}>
            {table.columns.map((c, i) => <option key={c.letter} value={i}>{c.name}</option>)}
          </optgroup>
        </select>
        {given.from === 'fixed' && <Fixed id={`${id}-fixed`} field={field} value={given.value} error={error} onChange={(value) => onChange({ from: 'fixed', value })} />}
        {given.from === 'column' && item && (
          <label className="at-field"><span>{t('excelToMcp.match.separator')}</span>
            <select className="cv-select" value={given.separator} onChange={(e) => onChange({ ...given, separator: e.target.value })}>
              {Object.entries(SEPARATORS).map(([value, key]) => <option key={key} value={value}>{t(`excelToMcp.separators.${key}`)}</option>)}
            </select>
          </label>
        )}
        <span id={`${id}-help`} className="em-arg__help">
          {error && <span className="cv-field-error">{t(error === 'required' ? 'excelToMcp.match.required' : `excelToMcp.problems.${error}`)}</span>}
          {given.doubtful && <span className="ax-note--warn">{t('excelToMcp.match.doubtful')}</span>}
          {given.from === 'column' && ['object', 'list'].includes(field.shape) && !item && <span>{t('excelToMcp.match.json')}</span>}
        </span>
      </div>
    </div>
  )
}

/** Where the value of each argument comes from: a column, the same value for all the rows, or nothing. */
const Matching = ({ fields, mapping, errors, table, disabled, onChange }) => {
  const { t } = useTranslation()
  if (fields.length === 0) return <p className="cv-banner">{t('excelToMcp.match.noArguments')}</p>
  return (
    <fieldset className="mc-fields em-args" disabled={disabled}>
      <legend className="visually-hidden">{t('excelToMcp.steps.match')}</legend>
      {fields.map((field) => (
        <Argument key={field.name} field={field} given={mapping[field.name] ?? { from: 'none' }} error={errors[field.name]} table={table}
          onChange={(given) => onChange({ ...mapping, [field.name]: given })} />
      ))}
    </fieldset>
  )
}

export default Matching
