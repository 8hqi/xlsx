"use client";

import React, { useId, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import {
  MAX_FIELDS, MAX_LISTED, MAX_ROWS, SEVERAL, joinFields, joinSize, matchRows, nameProblems, proposeNames, suggestJoin, takenNames, toRows, typedName,
} from '../../utils/joinSources'

// a path in a <select> or a Map
const idOf = (path) => (path ? JSON.stringify(path) : '')
const labelOf = (path) => path.join('.')
const NO_KEY = { leftKey: null, rightKey: null }

const KeySelect = ({ label, fields, value, onChange }) => {
  const { t } = useTranslation()
  return (
    <label className="at-field">
      <span>{label}</span>
      <select className="cv-select" dir="auto" value={idOf(value)} onChange={(e) => onChange(JSON.parse(e.target.value))}>
        <option value="" disabled>{t('mcp.join.chooseColumn')}</option>
        {fields.map(({ path }) => <option key={idOf(path)} value={idOf(path)}>{labelOf(path)}</option>)}
      </select>
    </label>
  )
}

/**
 * How the second source completes the rows, and what it will give before it is done.
 * rows: with the joins already made; base: the rows extracted, before any join; other: { name, items }
 */
const JoinSetup = ({ rows, base, name, other, disabled, onApply }) => {
  const { t } = useTranslation()
  const id = useId()
  const [keys, setKeys] = useState(NO_KEY) // what the user chose; the suggestion is used for the others
  const [off, setOff] = useState(null) // the columns left out, null: only the key
  const [renamed, setRenamed] = useState({})
  const [several, setSeveral] = useState('first')
  const [keep, setKeep] = useState(true)
  const [typedList, setTypedList] = useState(null)

  const right = useMemo(() => toRows(other.items), [other.items])
  const leftFields = useMemo(() => joinFields(rows).filter((f) => f.keyable), [rows])
  const fields = useMemo(() => joinFields(right), [right])
  const suggested = useMemo(() => suggestJoin(rows, right, { leftName: name, rightName: other.name }) ?? NO_KEY, [rows, right, name, other.name])
  const leftKey = keys.leftKey ?? suggested.leftKey
  const rightKey = keys.rightKey ?? suggested.rightKey
  const found = useMemo(() => (leftKey && rightKey ? matchRows(rows, right, leftKey, rightKey) : null), [rows, right, leftKey, rightKey])
  // a row left out by another join may come back with columns of its own
  const taken = useMemo(() => new Set([...takenNames(toRows(base)), ...takenNames(rows)]), [base, rows])

  const list = several === 'list' && found?.report.several > 0
  const isOff = (path) => (off ? off.has(idOf(path)) : idOf(path) === idOf(rightKey))
  const chosen = fields.filter((f) => !isOff(f.path)).map((f) => f.path)
  // in a list, the columns are among themselves
  const proposed = proposeNames(chosen, { taken: list ? undefined : taken, source: other.name })
  const names = chosen.map((path, i) => renamed[idOf(path)] ?? proposed[i])
  const problems = nameProblems(names, list ? new Set() : taken)
  const listName = typedList ?? proposeNames([[other.name]], { taken, source: other.name })[0]
  const listProblem = list && nameProblems([listName], taken)[0]

  const toggle = (path) => {
    const next = new Set(off ?? (rightKey ? [idOf(rightKey)] : []))
    if (!next.delete(idOf(path))) next.add(idOf(path))
    setOff(next)
  }

  const report = found?.report
  // with one match at most, the three ways are the same
  const way = report?.several > 0 ? several : 'first'
  const size = report && joinSize(report, { several: way, keep })
  const ready = report?.matched > 0 && !size.over && chosen.length > 0 && Object.keys(problems).length === 0 && !listProblem
  const apply = () => onApply({
    name: other.name, right, leftKey, rightKey, several: way, keep, listName: listName.trim(),
    columns: chosen.map((path, i) => ({ path, name: names[i].trim() })),
  })

  return (
    <div className="jn-setup">
      <fieldset className="jn-group" disabled={disabled}>
        <legend>{t('mcp.join.key')}</legend>
        <p className="ax-note">{t('mcp.join.keyHint')}</p>
        <div className="ax-fields mc-fields jn-narrow">
          <KeySelect label={t('mcp.join.keyIn', { name })} fields={leftFields} value={leftKey} onChange={(path) => setKeys((k) => ({ ...k, leftKey: path }))} />
          <KeySelect label={t('mcp.join.keyIn', { name: other.name })} fields={fields.filter((f) => f.keyable)} value={rightKey} onChange={(path) => setKeys((k) => ({ ...k, rightKey: path }))} />
        </div>
      </fieldset>

      {report && (
        <div className="jn-report" role="status">
          <p className={report.matched ? 'jn-good' : 'ax-note--warn'}>{t('mcp.join.report.matched', { count: report.matched, total: rows.length })}</p>
          {report.unmatched > 0 && (
            <p>{t('mcp.join.report.unmatched', { count: report.unmatched })}{' '}
              <span className="jn-examples">{t('mcp.join.report.examples')} {report.examples.map((e, i) => <React.Fragment key={i}>{i > 0 && ', '}<bdi>{e}</bdi></React.Fragment>)}</span></p>
          )}
          {report.blank > 0 && <p>{t('mcp.join.report.blank', { count: report.blank })}</p>}
          {report.several > 0 && <p>{t('mcp.join.report.several', { count: report.several })}</p>}
          {report.unused > 0 && <p>{t('mcp.join.report.unused', { count: report.unused, name: other.name })}</p>}
        </div>
      )}

      {report?.matched > 0 && (
        <>
          {report.several > 0 && (
            <fieldset className="jn-group" disabled={disabled}>
              <legend>{t('mcp.join.several.title')}</legend>
              {SEVERAL.map((s) => (
                <label key={s} className="jn-check">
                  <input type="radio" name={`${id}-several`} checked={several === s} onChange={() => setSeveral(s)} />
                  <span>{t(`mcp.join.several.${s}`)}</span>
                </label>
              ))}
              {list && (
                <label className="at-field jn-narrow">
                  <span>{t('mcp.join.listName')}</span>
                  <input className="cv-input" dir="auto" autoComplete="off" value={listName} aria-invalid={listProblem ? true : undefined}
                    aria-describedby={`${id}-list`} onChange={(e) => setTypedList(typedName(e.target.value))} />
                  <span id={`${id}-list`}>{listProblem && <span className="cv-field-error" role="alert">{t(`mcp.join.names.${listProblem}`)}</span>}</span>
                </label>
              )}
            </fieldset>
          )}

          <fieldset className="jn-group" disabled={disabled}>
            <legend>{t('mcp.join.columns')}</legend>
            <div className="mc-actions">
              <button type="button" className="cv-link" onClick={() => setOff(new Set())}>{t('combine.match.all')}</button>
              <button type="button" className="cv-link" onClick={() => setOff(new Set(fields.map((f) => idOf(f.path))))}>{t('combine.match.none')}</button>
            </div>
            <ul className="jn-columns">
              {fields.map(({ path }) => {
                const key = idOf(path)
                const at = chosen.indexOf(path)
                const problem = problems[at]
                return (
                  <li key={key}>
                    <label className="jn-check">
                      <input type="checkbox" className="cv-check" checked={at !== -1} onChange={() => toggle(path)} />
                      <bdi>{labelOf(path)}</bdi>
                    </label>
                    {at !== -1 && (
                      <span className="jn-name">
                        <input className="cv-input" dir="auto" autoComplete="off" value={names[at]} aria-label={t('mcp.join.nameOf', { name: labelOf(path) })}
                          aria-invalid={problem ? true : undefined} aria-describedby={problem ? `${id}-n${at}` : undefined}
                          onChange={(e) => { const typed = typedName(e.target.value); setRenamed((all) => ({ ...all, [key]: typed })) }} />
                        {problem && <span id={`${id}-n${at}`} className="cv-field-error" role="alert">{t(`mcp.join.names.${problem}`)}</span>}
                      </span>
                    )}
                  </li>
                )
              })}
            </ul>
            {fields.length >= MAX_FIELDS && <p className="ax-note">{t('mcp.join.manyColumns', { max: MAX_FIELDS })}</p>}
          </fieldset>

          <label className="jn-check">
            <input type="checkbox" className="cv-check" checked={keep} disabled={disabled} onChange={(e) => setKeep(e.target.checked)} />
            <span>{t('mcp.join.keep')}</span>
          </label>
        </>
      )}

      <div role="status">
        {report?.matched === 0 && <p className="ax-note ax-note--warn">{t('mcp.join.noMatch')}</p>}
        {!report && <p className="ax-note ax-note--warn">{t('mcp.join.noKey')}</p>}
        {report?.matched > 0 && chosen.length === 0 && <p className="ax-note ax-note--warn">{t('mcp.join.noColumns')}</p>}
        {report?.matched > 0 && (size.over
          ? <p className="ax-note ax-note--warn">{t(`mcp.join.over.${size.over}`, { found: (size.over === 'list' ? report.pairs : size.rows).toLocaleString(), max: (size.over === 'list' ? MAX_LISTED : MAX_ROWS).toLocaleString() })}</p>
          : <p><strong>{t('mcp.join.result', { count: size.rows })}</strong></p>)}
      </div>
      <button type="button" className="cv-btn cv-btn--primary mc-go" disabled={disabled || !ready} onClick={apply}>{t('mcp.join.apply')}</button>
    </div>
  )
}

export default JoinSetup
