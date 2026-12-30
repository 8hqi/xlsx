"use client";

import React, { useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { useTranslation } from 'react-i18next'
import { useAppState } from '@/app/app-state'
import { countRepeatedIds, fitExcel, itemsToTable } from '../../utils/fetchPages'
import { downloadTables } from '../../utils/excelExport'
import { tableToCsv, tableToSheet } from '../../utils/table'
import { download } from '../Converter/Actions'
import { DownloadIcon } from '../Converter/icons'
import Failure from './Failure'

const ROWS = 50
const COLUMNS = 60
const CELL_CHARS = 200

const display = (v) => {
  if (v === null) return ''
  const text = String(v)
  return text.length > CELL_CHARS ? `${text.slice(0, CELL_CHARS)}…` : text
}

/** https://api.example.com/v1/customers?page=1 -> "api.example.com-customers" */
const nameOf = (url) => {
  const { hostname, pathname } = new URL(url)
  const last = pathname.split('/').filter(Boolean).pop() ?? ''
  return [hostname, last].filter(Boolean).join('-').replace(/[^\w.-]+/g, '_').slice(0, 80)
}

const Result = ({ result, host, onResume }) => {
  const { t } = useTranslation()
  const router = useRouter()
  const { setIncomingWorkbook } = useAppState()
  const [failed, setFailed] = useState(false)
  const { items, pages, total, stopped, dropped, error, config } = result
  const table = useMemo(() => itemsToTable(items), [items])
  const excel = useMemo(() => fitExcel(table), [table])
  const repeatedIds = useMemo(() => countRepeatedIds(items), [items])
  const name = nameOf(config.url)
  const { columns, rows } = table

  const toExcel = () => {
    setFailed(false)
    try {
      downloadTables([{ name: 'data', ...excel.table }], `${name}.xlsx`)
    } catch {
      setFailed(true) // more than the memory of the tab, most likely
    }
  }
  const openInConverter = () => {
    setIncomingWorkbook({ fileName: `${name}.xlsx`, sheets: [tableToSheet(table, 'data')] })
    router.push('/excel-to-json')
  }

  const warnings = [
    stopped === 'maxPages' && t('apiToExcel.warnings.maxPages', { count: pages }),
    stopped === 'maxItems' && t('apiToExcel.warnings.maxItems', { max: items.length.toLocaleString() }),
    stopped === 'repeated' && t('apiToExcel.warnings.repeated'),
    stopped === 'aborted' && t('apiToExcel.warnings.aborted'),
    dropped > 0 && t('apiToExcel.warnings.dropped', { count: dropped }),
    stopped === 'end' && total !== null && total > items.length
      && t('apiToExcel.warnings.total', { total: total.toLocaleString(), rows: items.length.toLocaleString() }),
    repeatedIds > 0 && t('apiToExcel.warnings.repeatedIds', { count: repeatedIds }),
    table.rounded > 0 && t('apiToExcel.warnings.rounded', { count: table.rounded }),
    excel.cut > 0 && t('apiToExcel.warnings.cut', { count: excel.cut }),
    excel.columns > 0 && t('apiToExcel.warnings.columns', { count: excel.columns }),
  ].filter(Boolean)

  return (
    <>
      {error && (
        <Failure error={error} host={host}>
          {pages > 0 && <p>{t('apiToExcel.failure.kept', { page: error.page })}</p>}
          {onResume && (
            <button type="button" className="cv-btn" onClick={onResume}>{t('apiToExcel.resume', { page: pages + 1 })}</button>
          )}
        </Failure>
      )}
      {(pages > 0 || !error) && (
        <section className="cv-panel ax-result" aria-label={t('apiToExcel.result.title')}>
          <header className="cv-panel__head">
            <div>
              <h2 className="cv-panel__title">{t('apiToExcel.result.title')}</h2>
              <p className="ax-result__counts" role="status">
                {t('converter.file.rows', { count: rows.length })}, {t('converter.file.columns', { count: columns.length })}, {t('apiToExcel.pages', { count: pages })}
              </p>
            </div>
            <div className="cv-actions">
              <button type="button" className="cv-btn cv-btn--primary" disabled={!rows.length} onClick={toExcel}>
                <DownloadIcon />{t('apiToExcel.result.excel')}
              </button>
              {/* without the mark at the start, Excel shows the accents of a CSV file wrongly */}
              <button type="button" className="cv-btn" disabled={!rows.length}
                onClick={() => download(`\ufeff${tableToCsv(table)}`, `${name}.csv`, 'text/csv;charset=utf-8')}>
                <DownloadIcon />{t('apiToExcel.result.csv')}
              </button>
              <button type="button" className="cv-btn" disabled={!rows.length} onClick={openInConverter}>{t('apiToExcel.result.json')}</button>
            </div>
          </header>

          {failed && <p className="ax-warn ax-warn--error" role="alert">{t('apiToExcel.result.excelFailed')}</p>}
          {warnings.length > 0 && (
            <div className="ax-warn" role="alert">
              <ul>{warnings.map((text) => <li key={text}>{text}</li>)}</ul>
              {!error && onResume && (
                <button type="button" className="cv-btn cv-btn--small" onClick={onResume}>{t('apiToExcel.resume', { page: pages + 1 })}</button>
              )}
            </div>
          )}

          {rows.length === 0
            ? <p className="cv-empty-note">{t('apiToExcel.result.empty')}</p>
            : <>
              <div className="cv-sheet__scroll" tabIndex={0} role="region" aria-label={t('apiToExcel.result.preview')} dir="ltr">
                <table className="cv-sheet__table">
                  <thead>
                    <tr>
                      <th className="cv-sheet__rownum" aria-hidden="true" />
                      {columns.slice(0, COLUMNS).map((c) => <th key={c.letter} scope="col" className="cv-sheet__head" dir="auto" title={display(c.name)}>{display(c.name)}</th>)}
                    </tr>
                  </thead>
                  <tbody>
                    {rows.slice(0, ROWS).map((row, r) => (
                      <tr key={r}>
                        <th scope="row" className="cv-sheet__rownum">{r + 1}</th>
                        {row.slice(0, COLUMNS).map((v, c) => (
                          <td key={c} dir="auto" className={typeof v === 'number' ? 'is-num' : undefined}>{display(v)}</td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {rows.length > ROWS && <p className="ax-result__foot">{t('apiToExcel.result.firstRows', { shown: ROWS, total: rows.length.toLocaleString() })}</p>}
              {columns.length > COLUMNS && <p className="ax-result__foot">{t('apiToExcel.result.firstColumns', { shown: COLUMNS, total: columns.length.toLocaleString() })}</p>}
            </>}
        </section>
      )}
    </>
  )
}

export default Result
