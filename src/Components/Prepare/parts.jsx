"use client";

import React, { useEffect, useId, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { CloseIcon, DownIcon, UpIcon } from '../Converter/icons'

/**
 * A text input that only reports its value on Enter or when the focus leaves it: every change runs
 * all the steps again and makes one undo step.
 * validate(text) -> message, or nothing when the text is accepted.
 */
export const DraftInput = ({ value, onCommit, multiline = false, validate, className = 'cv-input', ...props }) => {
  const id = useId()
  const [draft, setDraft] = useState({ from: value, text: value })
  // the value changed elsewhere (undo, another structure applied)
  if (draft.from !== value) setDraft({ from: value, text: value })
  const error = validate?.(draft.text)
  const commit = () => { if (draft.text !== value && !error) onCommit(draft.text) }
  const Tag = multiline ? 'textarea' : 'input'
  return (
    <>
      <Tag
        {...props}
        className={className}
        value={draft.text}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${id}-err` : undefined}
        onChange={(e) => setDraft({ from: value, text: e.target.value })}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && !multiline) { e.preventDefault(); commit() }
        }}
      />
      {error && <span className="cv-field-error" id={`${id}-err`} role="alert">{error}</span>}
    </>
  )
}

export const Field = ({ label, children, wide }) => (
  <label className={`pp-field${wide ? ' pp-field--wide' : ''}`}><span>{label}</span>{children}</label>
)

export const Check = ({ label, checked, onChange }) => (
  <label className="pp-check">
    <input type="checkbox" className="cv-check" checked={checked} onChange={(e) => onChange(e.target.checked)} />
    <span>{label}</span>
  </label>
)

/** A button that opens the list of what can be added. choices: [{ type, title, hint }] */
export const AddChoices = ({ label, choices, onAdd, full, buttonRef }) => {
  const id = useId()
  const [open, setOpen] = useState(false)
  const list = useRef(null)
  useEffect(() => { if (open) list.current?.querySelector('button')?.focus() }, [open])
  const close = () => { setOpen(false); buttonRef.current?.focus() }
  return (
    <div className="pp-add" onKeyDown={(e) => { if (open && e.key === 'Escape') { e.stopPropagation(); close() } }}>
      <button type="button" className="cv-btn cv-btn--small" ref={buttonRef} aria-expanded={open} aria-controls={`${id}-list`}
        disabled={Boolean(full)} onClick={() => setOpen(!open)}>
        {label}
      </button>
      {full && <p className="pp-hint">{full}</p>}
      <ul className="pp-choices" id={`${id}-list`} ref={list} hidden={!open}>
        {choices.map((c) => (
          <li key={c.type}>
            <button type="button" className="pp-choice" onClick={() => { setOpen(false); onAdd(c.type) }}>
              <strong>{c.title}</strong>
              <span>{c.hint}</span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  )
}

/** Keeps the keyboard focus in the list: on the item just added, or on the add button after a removal. */
export const useListFocus = (items) => {
  const list = useRef(null)
  const add = useRef(null)
  const next = useRef(null)
  useEffect(() => {
    if (next.current === null) return
    const item = [...(list.current?.children ?? [])].find((el) => el.dataset.item === next.current)
    ;(item ?? add.current)?.focus()
    next.current = null
  }, [items])
  return { list, add, focusItem: (id) => { next.current = id }, focusAdd: () => { next.current = '' } }
}

/** One step or check: its name, on / off, order (when onMove is given), remove, and its options. */
export const Item = ({ id, title, hint, on, onToggle, index, count, onMove, onRemove, children }) => {
  const { t } = useTranslation()
  const tool = (step, label, Icon) => {
    const stuck = index + step < 0 || index + step >= count
    // aria-disabled and not disabled: the button keeps the focus once the item is at the end of the list
    return (
      <button type="button" className="cv-icon-btn" title={label} aria-label={`${label}: ${title}`} aria-disabled={stuck}
        onClick={() => { if (!stuck) onMove(step) }}><Icon /></button>
    )
  }
  return (
    <li className={`pp-item${on ? '' : ' is-off'}`} data-item={id} tabIndex={-1} aria-label={onMove ? `${index + 1}. ${title}` : title}>
      <div className="pp-item__head">
        <label className="pp-item__name">
          <input type="checkbox" className="cv-check" checked={on} onChange={(e) => onToggle(e.target.checked)} />
          <strong>{onMove && <span className="pp-item__number">{index + 1}.</span>} {title}</strong>
        </label>
        <span className="pp-item__tools">
          {onMove && tool(-1, t('converter.keys.moveUp'), UpIcon)}
          {onMove && tool(1, t('converter.keys.moveDown'), DownIcon)}
          <button type="button" className="cv-icon-btn" title={t('clean.remove')} aria-label={`${t('clean.remove')}: ${title}`} onClick={onRemove}>
            <CloseIcon />
          </button>
        </span>
      </div>
      <p className="pp-hint">{hint}</p>
      {on && children}
    </li>
  )
}

/** One column by name. A name that is not in this file stays in the list, marked as such. */
export const ColumnSelect = ({ label, columns, value, onChange }) => {
  const { t } = useTranslation()
  const known = value === '' || columns.some((c) => c.name === value)
  return (
    <Field label={label}>
      <select className="cv-select" value={value} onChange={(e) => onChange(e.target.value)}>
        <option value="" disabled>{t('clean.choose')}</option>
        {!known && <option value={value}>{t('clean.notInFile', { name: value })}</option>}
        {columns.map((c) => <option key={c.name} value={c.name}>{c.name}</option>)}
      </select>
    </Field>
  )
}

/** Several columns by name. every: label of the choice "all of them", when nothing chosen means that. */
export const ColumnChecks = ({ label, columns, value, onChange, every }) => {
  const { t } = useTranslation()
  const names = new Set(columns.map((c) => c.name))
  const chosen = new Set(value)
  const toggle = (name, on) => onChange(on ? [...value, name] : value.filter((n) => n !== name))
  return (
    <fieldset className="pp-columns">
      <legend>{label}</legend>
      <div className="pp-columns__list">
        {every && <Check label={every} checked={value.length === 0} onChange={() => onChange([])} />}
        {value.filter((n) => !names.has(n)).map((n) => (
          <Check key={`missing ${n}`} label={t('clean.notInFile', { name: n })} checked onChange={() => toggle(n, false)} />
        ))}
        {columns.map((c) => (
          <Check key={c.name} label={<bdi>{c.name}</bdi>} checked={chosen.has(c.name)} onChange={(on) => toggle(c.name, on)} />
        ))}
      </div>
    </fieldset>
  )
}
