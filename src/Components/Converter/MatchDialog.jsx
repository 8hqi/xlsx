"use client";

import React, { useEffect, useId, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { CloseIcon } from './icons'
import { parseJsonBody } from '../../utils/http'
import { matchColumns, readTarget, shapeFromMatches, valuesFit } from '../../utils/matchColumns'
import { TEMPLATES, checksFor } from '../../utils/templates'
import { isBlank } from '../../utils/table'
import './match-dialog.css'

const PAGE = 100 // keys shown at a time
const UNSUPPORTED_SHOWN = 10
const PLACEHOLDER = '[\n  {\n    "firstName": "Amina",\n    "email": "amina@example.com",\n    "address": { "city": "Casablanca" }\n  }\n]'

const NO_EDITS = new Map()
const exampleText = (template) => JSON.stringify(template.target, null, 2)

const KeyPath = ({ target }) => (
  <code className="md-path" dir="ltr">
    {target.path.map((key, i) => (
      <React.Fragment key={i}>
        {i > 0 && <span className="md-path__dot">.</span>}
        <span className={i < target.path.length - 1 ? 'md-path__parent' : undefined}>
          {key}{target.listDepth === i + 1 && '[]'}
        </span>
      </React.Fragment>
    ))}
  </code>
)

/**
 * Builds the structure from an example of the JSON to produce: paste it (or take a template),
 * check the column proposed for each key, apply.
 * table: { columns, rows }
 * onApply({ nodes, output: { root, rootKey }, checks })
 */
const MatchDialog = ({ table, onApply, onClose }) => {
  const { t } = useTranslation()
  const id = useId()
  const dialog = useRef(null)
  const heading = useRef(null)
  const [text, setText] = useState('')
  const [template, setTemplate] = useState(null)
  const [error, setError] = useState('')
  const [example, setExample] = useState(null) // { value } once read: step 2
  const [wrapper, setWrapper] = useState(undefined) // the user's choice, undefined = the rule of readTarget
  const [edits, setEdits] = useState(NO_EDITS) // target index -> column or null, chosen by the user
  const [limit, setLimit] = useState(PAGE)

  useEffect(() => {
    const el = dialog.current
    if (el && !el.open) el.showModal()
  }, [])

  // the content of the dialog was replaced: say so to keyboard and screen reader users
  useEffect(() => {
    if (example) {
      heading.current?.focus()
      dialog.current.scrollTop = 0
    }
  }, [example])

  const target = useMemo(() => (example ? readTarget(example.value, { wrapper }) : null), [example, wrapper])
  const proposed = useMemo(() => (target ? matchColumns(target.targets, table) : []), [target, table])
  const matches = useMemo(
    () => proposed.map((m, i) => (edits.has(i) ? { column: edits.get(i), sure: true, reason: null } : m)),
    [proposed, edits]
  )
  const usedBy = useMemo(() => new Map(matches.flatMap((m, i) => (m.column === null ? [] : [[m.column, i]]))), [matches])
  const checks = useMemo(
    () => (template && target ? checksFor(template, target.targets, matches, table.columns) : []),
    [template, target, matches, table]
  )

  // first value of a column, and whether its values look like a type: read once per column
  const inspect = useMemo(() => {
    const samples = new Map()
    const fit = new Map()
    return {
      sample: (column) => {
        if (!samples.has(column)) samples.set(column, table.rows.find((r) => !isBlank(r[column]))?.[column] ?? null)
        return samples.get(column)
      },
      fits: (column, type) => {
        const key = `${type} ${column}`
        if (!fit.has(key)) fit.set(key, valuesFit(table.rows, column, type))
        return fit.get(key)
      },
    }
  }, [table])

  const filled = usedBy.size
  const doubtful = matches.filter((m, i) => m.column !== null && (!m.sure || !inspect.fits(m.column, target.targets[i].type))).length
  const missing = matches.length - filled
  const unused = table.columns.length - filled

  const start = (value, from) => {
    const read = readTarget(value)
    if (read.error) {
      setError(t(`match.errors.${read.error}`))
      return
    }
    setError('')
    setTemplate(from)
    setWrapper(undefined)
    setEdits(NO_EDITS)
    setLimit(PAGE)
    setExample({ value })
  }

  const readText = () => {
    const parsed = parseJsonBody(text)
    if (!parsed.ok) {
      setError(parsed.line
        ? t('match.errors.jsonAt', { line: parsed.line, column: parsed.column })
        : t('match.errors.json'))
      return
    }
    // the checks of a template only go with its own keys
    start(parsed.value, template && text === exampleText(template) ? template : null)
  }

  const chooseTemplate = (item) => {
    setText(exampleText(item))
    start(item.target, item)
  }

  // a column fills one key: choosing it elsewhere takes it from the key that had it
  const choose = (index, column) => setEdits((prev) => {
    const next = new Map(prev)
    const owner = column === null ? undefined : usedBy.get(column)
    if (owner !== undefined && owner !== index) next.set(owner, null)
    next.set(index, column)
    return next
  })

  const switchWrapper = (on) => {
    setWrapper(on)
    setEdits(NO_EDITS)
    setLimit(PAGE)
  }

  const submit = (e) => {
    e.preventDefault()
    if (!example) {
      readText()
      return
    }
    if (filled === 0) return
    onApply({
      nodes: shapeFromMatches(target.targets, matches, table.columns, { keepOthers: true }),
      output: { root: target.root, rootKey: target.rootKey ?? 'data' },
      checks,
    })
  }

  // what to tell under the select of a key
  const note = (match, type) => {
    if (match.column === null) return { tone: 'none', text: t('match.notFilled') }
    if (!inspect.fits(match.column, type)) return { tone: 'check', text: t('match.misfit', { type: t(`converter.types.${type}`) }) }
    if (!match.sure) return { tone: 'check', text: t(`match.reasons.${match.reason}`) }
    return null
  }

  return (
    <dialog ref={dialog} className="cv-dialog md-dialog" aria-labelledby={`${id}-title`} onClose={onClose}
      onCancel={(e) => { e.preventDefault(); onClose() }}>
      <form className="cv-dialog__body" onSubmit={submit}>
        <header className="cv-dialog__head">
          <h2 id={`${id}-title`} ref={heading} tabIndex={-1} className="cv-dialog__title md-title">
            {example ? t('match.checkTitle') : t('match.title')}
          </h2>
          <button type="button" className="cv-icon-btn" aria-label={t('apiTester.cancel')} onClick={onClose}><CloseIcon /></button>
        </header>

        {!example && (
          <>
            <p className="cv-dialog__hint">{t('match.text')}</p>
            <div className="cv-dialog__field">
              <label className="cv-dialog__label" htmlFor={`${id}-json`}>{t('match.example')}</label>
              <textarea id={`${id}-json`} className="cv-input md-json" value={text} dir="ltr" spellCheck="false" autoFocus
                placeholder={PLACEHOLDER} aria-invalid={error ? true : undefined} aria-describedby={error ? `${id}-err` : undefined}
                onChange={(e) => { setText(e.target.value); setError('') }} />
              {error && <span className="cv-field-error" id={`${id}-err`} role="alert">{error}</span>}
            </div>
            <fieldset className="md-templates">
              <legend className="cv-dialog__label">{t('match.templates')}</legend>
              <div className="md-templates__list">
                {TEMPLATES.map((item) => (
                  <button key={item.id} type="button" className="md-template" onClick={() => chooseTemplate(item)}>
                    <span className="md-template__name">{t(`templates.${item.id}.name`)}</span>
                    <span className="cv-dialog__hint">{t(`templates.${item.id}.text`)}</span>
                  </button>
                ))}
              </div>
            </fieldset>
            <footer className="cv-dialog__foot">
              <button type="button" className="cv-btn" onClick={onClose}>{t('apiTester.cancel')}</button>
              <button type="submit" className="cv-btn cv-btn--primary" disabled={!text.trim()}>{t('match.next')}</button>
            </footer>
          </>
        )}

        {example && (
          <>
            {target.wrapper && (
              <fieldset className="md-wrapper">
                <legend className="cv-dialog__label">{t('match.wrapper.title', { key: target.wrapper.key })}</legend>
                <label className="cv-dialog__check">
                  <input type="radio" name={`${id}-wrapper`} checked={target.wrapper.on} onChange={() => switchWrapper(true)} />
                  <span>{t('match.wrapper.on')}</span>
                </label>
                <label className="cv-dialog__check">
                  <input type="radio" name={`${id}-wrapper`} checked={!target.wrapper.on} onChange={() => switchWrapper(false)} />
                  <span>{t('match.wrapper.off')}</span>
                </label>
              </fieldset>
            )}
            {target.single && <p className="cv-dialog__hint">{t('match.single')}</p>}
            {target.error && <p className="cv-field-error" role="alert">{t(`match.errors.${target.error}`)}</p>}

            {target.unsupported.length > 0 && (
              <div className="cv-banner md-unsupported">
                <p>{t('match.unsupported.title', { count: target.unsupported.length })}</p>
                <ul>
                  {target.unsupported.slice(0, UNSUPPORTED_SHOWN).map(({ path, reason }) => (
                    <li key={JSON.stringify(path)}>
                      <code className="md-path" dir="ltr">{path.map((k) => (k.trim() === '' ? '""' : k)).join('.')}</code>
                      <span>{t(`match.unsupported.${reason}`)}</span>
                    </li>
                  ))}
                </ul>
                {target.unsupported.length > UNSUPPORTED_SHOWN && (
                  <p>{t('match.unsupported.more', { count: target.unsupported.length - UNSUPPORTED_SHOWN })}</p>
                )}
              </div>
            )}

            <p className="md-summary" role="status">
              <strong>{t('match.summary.filled', { count: filled, total: matches.length })}</strong>
              {doubtful > 0 && <span className="md-summary__check">{t('match.summary.doubtful', { count: doubtful })}</span>}
              {missing > 0 && <span>{t('match.summary.missing', { count: missing })}</span>}
            </p>

            <table className="md-table">
              <thead>
                <tr>
                  <th scope="col">{t('match.key')}</th>
                  <th scope="col">{t('match.column')}</th>
                  <th scope="col">{t('match.sample')}</th>
                </tr>
              </thead>
              <tbody>
                {target.targets.slice(0, limit).map((item, i) => {
                  const match = matches[i]
                  const info = note(match, item.type)
                  const value = match.column === null ? null : inspect.sample(match.column)
                  return (
                    <tr key={JSON.stringify(item.path)} className={info ? `is-${info.tone}` : undefined}>
                      <th scope="row"><KeyPath target={item} /></th>
                      <td>
                        <select className="cv-select md-select" value={match.column ?? ''}
                          aria-label={t('match.columnFor', { key: item.path.join('.') })}
                          aria-describedby={info ? `${id}-note-${i}` : undefined}
                          onChange={(e) => choose(i, e.target.value === '' ? null : Number(e.target.value))}>
                          <option value="">{t('match.none')}</option>
                          {table.columns.map((column, c) => {
                            const owner = usedBy.get(c)
                            return (
                              <option key={column.letter} value={c}>
                                {owner !== undefined && owner !== i
                                  ? t('match.usedBy', { column: column.name, key: target.targets[owner].path.join('.') })
                                  : column.name}
                              </option>
                            )
                          })}
                        </select>
                        {info && <span className={`md-note md-note--${info.tone}`} id={`${id}-note-${i}`}>{info.text}</span>}
                      </td>
                      <td className="md-sample">
                        {match.column !== null && (value === null
                          ? <em>{t('match.emptyColumn')}</em>
                          : <span title={String(value)}><bdi>{String(value)}</bdi></span>)}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
            {target.targets.length > limit && (
              <button type="button" className="cv-btn cv-btn--small md-more" onClick={() => setLimit((n) => n + PAGE)}>
                {t('match.more', { count: target.targets.length - limit })}
              </button>
            )}

            <div className="md-after">
              {unused > 0 && <p className="cv-dialog__hint">{t('match.unused', { count: unused })}</p>}
              {checks.length > 0 && <p className="cv-dialog__hint">{t('match.checks', { count: checks.length })}</p>}
            </div>

            <footer className="cv-dialog__foot">
              <button type="button" className="cv-btn cv-btn--quiet md-back" onClick={() => setExample(null)}>{t('match.back')}</button>
              <button type="button" className="cv-btn" onClick={onClose}>{t('apiTester.cancel')}</button>
              <button type="submit" className="cv-btn cv-btn--primary" disabled={filled === 0}>{t('match.apply')}</button>
            </footer>
          </>
        )}
      </form>
    </dialog>
  )
}

export default MatchDialog
