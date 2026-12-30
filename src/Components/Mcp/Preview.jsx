"use client";

import React, { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { SAMPLE_ROWS, changesNothing, heavyShare } from '../../utils/mcp/writePlan'
import './preview.css'

const COUNTS = ['added', 'changed', 'removed', 'unchanged', 'left', 'repeated']
const KINDS = ['changed', 'removed', 'added']
const MAX_COLUMNS = 20
const MAX_TEXT = 200
/** Refusals told in the words of the writing. */
const KNOWN = ['changed', 'tableTaken', 'tableGone', 'excelRows', 'library']

const textOf = (v, quoted) => {
  const text = quoted || typeof v === 'object' ? JSON.stringify(v) : String(v)
  return text.length > MAX_TEXT ? `${text.slice(0, MAX_TEXT)}…` : text
}

const Value = ({ value, quoted }) => {
  const { t } = useTranslation()
  return value === null || value === undefined || value === ''
    ? <i className="mc-plan__empty">{t('mcp.preview.empty')}</i>
    : <span dir="auto">{textOf(value, quoted)}</span>
}

const Change = ({ before, after }) => {
  const { t } = useTranslation()
  // 1 and "1" look the same without their quotes
  const quoted = String(before) === String(after)
  return (
    <>
      <del><span className="visually-hidden">{t('mcp.preview.old')} </span><Value value={before} quoted={quoted} /></del>
      {' '}
      <ins><span className="visually-hidden">{t('mcp.preview.new')} </span><Value value={after} quoted={quoted} /></ins>
    </>
  )
}

const Rows = ({ plan }) => {
  const { t } = useTranslation()
  const [asked, setAsked] = useState('all')
  const kinds = KINDS.filter((k) => plan[k] > 0)
  const filter = kinds.length > 1 && (asked === 'all' || kinds.includes(asked)) ? asked : kinds[0]
  const all = filter === 'all'
  const each = Math.floor(SAMPLE_ROWS / kinds.length)
  const shown = (all ? kinds : [filter]).flatMap((kind) => plan.samples[kind].slice(0, all ? each : SAMPLE_ROWS).map((row, i) => ({
    id: `${kind}${i}`, kind, row: kind === 'changed' ? row.after : row, before: row.before, cells: new Set(row.cells),
  })))
  const total = all ? kinds.reduce((n, k) => n + plan[k], 0) : plan[filter]

  // the key first, then the columns that change; only these when the changed rows are looked at
  const touched = new Set(shown.flatMap((r) => [...r.cells]))
  const rank = (i) => (plan.columns[i].key ? 0 : touched.has(i) ? 1 : 2)
  const order = plan.columns.map((_, i) => i).filter((i) => filter !== 'changed' || rank(i) < 2).sort((a, b) => rank(a) - rank(b) || a - b)
  const columns = order.slice(0, MAX_COLUMNS)

  return (
    <>
      {kinds.length > 1 && (
        <div className="mc-plan__filter" role="group" aria-label={t('mcp.preview.filter')}>
          {['all', ...kinds].map((k) => (
            <button key={k} type="button" className={`cv-btn cv-btn--small${filter === k ? ' is-on' : ''}`} aria-pressed={filter === k} onClick={() => setAsked(k)}>
              {t(`mcp.preview.show.${k}`)}
            </button>
          ))}
        </div>
      )}
      {/* focusable: a wide table scrolls with the keyboard too */}
      <div className="mc-plan__scroll" tabIndex={0} role="group" aria-label={t('mcp.preview.table')}>
        <table className="mc-plan__table">
          <thead>
            <tr>
              <th scope="col">{t('mcp.preview.what')}</th>
              {columns.map((i) => <th key={i} scope="col" className={plan.columns[i].key ? 'is-key' : undefined}><span dir="auto">{plan.columns[i].name}</span></th>)}
            </tr>
          </thead>
          <tbody>
            {shown.map(({ id, kind, row, before, cells }) => (
              <tr key={id}>
                <td><span className={`mc-plan__tag is-${kind}`}>{t(`mcp.preview.tags.${kind}`)}</span></td>
                {columns.map((i) => (
                  <td key={i}>{cells.has(i) ? <Change before={before[i]} after={row[i]} /> : <Value value={row[i]} />}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {(shown.length < total || order.length > columns.length) && (
        <p className="ax-note">
          {shown.length < total && t('mcp.preview.first', { shown: shown.length, total })}{' '}
          {order.length > columns.length && t('mcp.preview.columns', { shown: columns.length, total: order.length })}
        </p>
      )}
    </>
  )
}

/** What the writing will change, before it is done. state: see usePlan.js. Drawn by Write.jsx above its button. */
const Preview = ({ state: { plan, error, busy } }) => {
  const { t } = useTranslation()
  if (!plan && !error && !busy) return null
  const heavy = plan ? heavyShare(plan) : 0
  const nothing = plan && changesNothing(plan)

  return (
    <section className="mc-plan" aria-labelledby="mc-plan-title" aria-busy={busy}>
      <h3 className="mc-plan__title" id="mc-plan-title">{t('mcp.preview.title')}</h3>
      <div className="mc-plan__head" role="status">
        {!plan && busy && <p className="ax-note">{t('mcp.preview.busy')}</p>}
        {plan && (
          <>
            {nothing && <p className="cv-banner">{t('mcp.preview.nothing')}</p>}
            <ul className="mc-plan__counts">
              {COUNTS.filter((k) => plan[k] > 0).map((k) => <li key={k} className={`is-${k}`}>{t(`mcp.preview.${k}`, { count: plan[k] })}</li>)}
            </ul>
            {plan.reordered && plan.added + plan.changed + plan.removed === 0 && <p className="ax-note">{t('mcp.preview.reordered')}</p>}
            {heavy > 0 && <p className="mc-plan__warning">{t('mcp.preview.heavy', { percent: heavy })}</p>}
            {plan.emptied.length > 0 && <p className="mc-plan__warning">{t('mcp.preview.emptied', { columns: plan.emptied.join(', ') })}</p>}
          </>
        )}
        {error && (
          <div className="mc-plan__warning">
            <p>{error.code === 'sql'
              ? t(error.row ? 'mcp.preview.refused' : 'mcp.preview.refusedTable', { row: error.row })
              : KNOWN.includes(error.code) ? t(`mcp.write.errors.${error.code}`) : t('mcp.preview.failed')}</p>
            {error.code === 'sql' && <pre className="mc-words" dir="ltr">{error.message}</pre>}
          </div>
        )}
      </div>
      {plan && plan.added + plan.changed + plan.removed > 0 && <Rows plan={plan} />}
    </section>
  )
}

export default Preview
