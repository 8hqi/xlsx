"use client";

import React, { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { STATUSES, reportTable, statusOf } from '../../utils/mcp/rowCalls'
import { downloadFitted } from '../../utils/excelExport'
import { isBlank, tableToCsv } from '../../utils/table'
import { baseName, download } from '../Converter/Actions'
import { DownloadIcon } from '../Converter/icons'

const SHOWN = 50

/** What became of a row, in words. */
const useExplain = () => {
  const { t } = useTranslation()
  return (row, outcome) => {
    if (row.problems) {
      return row.problems.map(({ name, code, value }) => `${name ? `${name}: ` : ''}${t(`excelToMcp.problems.${code}`)}${value === undefined ? '' : ` (${value})`}`).join(' ')
    }
    if (!outcome || outcome.status === 'sending') return ''
    if (outcome.status === 'done') return outcome.byUser ? t('excelToMcp.report.byUser') : outcome.text
    if (outcome.reason === 'said') return outcome.message || t('excelToMcp.reasons.said')
    return [t(`excelToMcp.reasons.${outcome.reason}`, { status: outcome.http }), outcome.message].filter(Boolean).join(' ')
  }
}

/**
 * The rows and what became of them. version changes with `sent`, which is the same Map all along.
 * onResolve(index, sentAlready): what the user decided about an uncertain row
 */
const Report = ({ table, plan, sent, version, fileName, busy, onResolve, onRetryRefused, onDownloaded }) => {
  const { t } = useTranslation()
  const explain = useExplain()
  const [filter, setFilter] = useState('all')
  const [shown, setShown] = useState(SHOWN)
  const [warning, setWarning] = useState('')
  const groups = useMemo(() => {
    const out = Object.fromEntries(STATUSES.map((status) => [status, []]))
    plan.forEach((row) => out[statusOf(row, sent)].push(row))
    return out
  }, [plan, sent, version]) // eslint-disable-line react-hooks/exhaustive-deps
  const rows = filter === 'all' ? plan : groups[filter]

  const show = (next) => { setFilter(next); setShown(SHOWN) }
  const file = `${baseName(fileName)}-report`
  const report = () => reportTable({
    table, plan, sent,
    labels: {
      status: t('excelToMcp.report.status'), message: t('excelToMcp.report.message'), explain,
      words: Object.fromEntries(STATUSES.map((status) => [status, t(`excelToMcp.status.${status}`)])),
      result: (name) => t('excelToMcp.report.result', { name }),
    },
  })
  const toExcel = () => {
    setWarning('')
    try {
      const cut = downloadFitted([{ name: t('excelToMcp.report.sheet'), ...report() }], `${file}.xlsx`)
      if (cut > 0) setWarning(t('excelFile.cut', { count: cut }))
      onDownloaded()
    } catch {
      setWarning(t('excelFile.failed'))
    }
  }
  const toCsv = () => {
    download(`\ufeff${tableToCsv(report())}`, `${file}.csv`, 'text/csv;charset=utf-8')
    onDownloaded()
  }

  return (
    <section className="db-step em-report" aria-labelledby="em-report">
      <div className="db-step__bar">
        <h2 className="db-step__title" id="em-report">{t('excelToMcp.report.title')}</h2>
        <div className="db-step__tools">
          <button type="button" className="cv-btn cv-btn--small" disabled={busy} onClick={toExcel}><DownloadIcon />{t('excelToMcp.report.excel')}</button>
          <button type="button" className="cv-btn cv-btn--small" disabled={busy} onClick={toCsv}><DownloadIcon />CSV</button>
        </div>
      </div>
      {warning && <p className="ax-note ax-note--warn" role="alert">{warning}</p>}
      <div className="em-filters" role="group" aria-label={t('excelToMcp.report.filter')}>
        {['all', ...STATUSES].filter((s) => s === 'all' || s === filter || groups[s].length > 0).map((s) => (
          <button key={s} type="button" className={`em-filter${filter === s ? ' is-on' : ''}`} aria-pressed={filter === s} onClick={() => show(s)}>
            {t(`excelToMcp.status.${s}`)} <span className="em-count">{s === 'all' ? plan.length : groups[s].length}</span>
          </button>
        ))}
      </div>
      {groups.uncertain.length > 0 && <p className="ax-note ax-note--warn">{t('excelToMcp.report.uncertain')}</p>}
      {groups.refused.length > 0 && (
        <p className="ax-note">{t('excelToMcp.report.refused')}{' '}
          <button type="button" className="cv-link" disabled={busy} onClick={onRetryRefused}>{t('excelToMcp.report.retryRefused', { count: groups.refused.length })}</button>
        </p>
      )}
      <ul className="em-rows">
        {rows.slice(0, shown).map((row) => {
          const status = statusOf(row, sent)
          const text = explain(row, sent.get(row.index))
          return (
            <li key={row.index} className={`em-row em-row--${status}`}>
              <span className="em-row__head">
                <strong>{t('excelToMcp.row', { row: row.index + 1 })}</strong>
                <span className="em-badge">{t(`excelToMcp.status.${status}`)}</span>
              </span>
              <span className="em-row__cells"><bdi>{table.rows[row.index].filter((v) => !isBlank(v)).slice(0, 3).join(', ').slice(0, 160)}</bdi></span>
              {text && <span className="em-row__text" dir={status === 'done' || status === 'refused' ? 'auto' : undefined}>{text.slice(0, 400)}</span>}
              {status === 'uncertain' && (
                <span className="mc-actions">
                  <button type="button" className="cv-btn cv-btn--small" disabled={busy} onClick={() => onResolve(row.index, true)}>{t('excelToMcp.report.wasDone')}</button>
                  <button type="button" className="cv-btn cv-btn--small" disabled={busy} onClick={() => onResolve(row.index, false)}>{t('excelToMcp.report.sendAgain')}</button>
                </span>
              )}
            </li>
          )
        })}
      </ul>
      {rows.length > shown && (
        <button type="button" className="cv-btn cv-btn--small mc-go" onClick={() => setShown((n) => n + 4 * SHOWN)}>{t('converter.sheet.showMore')}</button>
      )}
    </section>
  )
}

export default Report
