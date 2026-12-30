import React, { useId, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { changeType, TYPE_GROUPS } from '../../utils/fakeData'
import { CloseIcon, DownIcon, UpIcon } from '../Converter/icons'

// what is asked for a type: [option, kind of input]
const OPTIONS = {
  id: [['prefix', 'text'], ['start', 'number']],
  pattern: [['pattern', 'text']],
  integer: [['min', 'number'], ['max', 'number']],
  decimal: [['min', 'number'], ['max', 'number']],
  date: [['min', 'date'], ['max', 'date']],
  datetime: [['min', 'date'], ['max', 'date']],
  oneOf: [['values', 'long']],
  constant: [['value', 'long']],
}

/** One key of the structure: its name, what it holds, and the settings of that type. */
const FieldRow = ({ field, error, sample, isNew, first, last, onChange, onMove, onRemove }) => {
  const { t } = useTranslation()
  const id = useId()
  const [asked, setAsked] = useState(false) // the share of empty values is asked for
  const withEmpty = asked || field.empty !== '0'
  const label = field.key.trim() || t('fakeData.fields.unnamed')
  const keyError = ['key', 'duplicate', 'conflict'].includes(error)
  // an empty key just added is not a mistake yet: it is told next to the data
  const shown = error && !(error === 'key' && !field.key)

  const labelOf = (option, kind) => (kind === 'date' ? t(`fakeData.options.${option === 'min' ? 'from' : 'to'}`) : t(`fakeData.options.${option}`))

  return (
    <li className={`fd-field${isNew ? ' is-new' : ''}`}>
      <div className="fd-field__main">
        <input className="cv-input fd-key" dir="ltr" spellCheck="false" autoComplete="off" maxLength={200} value={field.key}
          placeholder={t('fakeData.fields.key')} aria-label={t('fakeData.fields.key')}
          aria-invalid={(shown && keyError) || undefined} aria-describedby={shown ? `${id}-error` : undefined}
          onChange={(e) => onChange({ ...field, key: e.target.value })} />
        <select className="cv-select" value={field.type} aria-label={t('fakeData.fields.type', { name: label })}
          onChange={(e) => onChange(changeType(field, e.target.value))}>
          {Object.entries(TYPE_GROUPS).map(([group, types]) => (
            <optgroup key={group} label={t(`fakeData.groups.${group}`)}>
              {types.map((type) => <option key={type} value={type}>{t(`fakeData.types.${type}`)}</option>)}
            </optgroup>
          ))}
        </select>
        <span className="fd-field__tools">
          <button type="button" className="cv-icon-btn" disabled={first} onClick={() => onMove(-1)} aria-label={t('fakeData.fields.up', { name: label })}><UpIcon /></button>
          <button type="button" className="cv-icon-btn" disabled={last} onClick={() => onMove(1)} aria-label={t('fakeData.fields.down', { name: label })}><DownIcon /></button>
          <button type="button" className="cv-icon-btn" onClick={onRemove} aria-label={t('fakeData.fields.remove', { name: label })}><CloseIcon /></button>
        </span>
      </div>
      <div className="fd-field__options">
        {sample && <p className="fd-sample">{t('fakeData.fields.example')} <bdi>{sample}</bdi></p>}
        {(OPTIONS[field.type] ?? []).map(([option, kind]) => (
          <label key={option} className={kind === 'long' ? 'is-long' : option === 'pattern' ? 'is-wide' : undefined}>
            <span>{labelOf(option, kind)}</span>
            <input className="cv-input" type={kind === 'date' ? 'date' : 'text'} inputMode={kind === 'number' ? 'decimal' : undefined}
              dir={kind === 'long' ? 'auto' : 'ltr'} value={field[option] ?? ''} maxLength={2000}
              onChange={(e) => onChange({ ...field, [option]: e.target.value })} />
          </label>
        ))}
        {!withEmpty && <button type="button" className="fd-more" onClick={() => setAsked(true)}>{t('fakeData.options.addEmpty')}</button>}
        {withEmpty && <label>
          <span>{t('fakeData.options.empty')}</span>
          <input className="cv-input fd-tiny" autoFocus={asked} inputMode="numeric" dir="ltr" value={field.empty} onChange={(e) => onChange({ ...field, empty: e.target.value })} />
        </label>}
      </div>
      {shown && <p className="cv-field-error" id={`${id}-error`}>{t(`fakeData.errors.${error}`)}</p>}
    </li>
  )
}

export default React.memo(FieldRow, (a, b) => a.field === b.field && a.error === b.error && a.sample === b.sample && a.isNew === b.isNew && a.first === b.first && a.last === b.last)
