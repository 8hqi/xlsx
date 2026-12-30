"use client";

import React, { useEffect, useId, useState } from 'react'
import { useRouter } from 'next/navigation'
import { useTranslation } from 'react-i18next'
import { useAppState } from '@/app/app-state'
import { tableToCsv } from '../../utils/table'
import { downloadTables } from '../../utils/excelExport'
import { tableToSheet } from '../../utils/table'
import { download } from '../Converter/Actions'
import { DownloadIcon } from '../Converter/icons'

const ROWS = 50
const COLUMNS = 60
// limits of an Excel sheet, headers included
const EXCEL_ROWS = 1048576
const EXCEL_COLUMNS = 16384

const display = (v) => (v === null || v === undefined ? '' : String(v))

/** The combined table: its report (children), the first rows and what can be done with it. */
const Result = ({ table, name, children }) => {
  const { t } = useTranslation()
  const router = useRouter()
  const { setIncomingWorkbook } = useAppState()
  const id = useId()
  const [failed, setFailed] = useState(false)
  const { columns, rows } = table
  const empty = rows.length === 0
  const tooBig = rows.length + 1 > EXCEL_ROWS || columns.length > EXCEL_COLUMNS
  const shownColumns = columns.slice(0, COLUMNS)
  const shownRows = rows.slice(0, ROWS)

  useEffect(() => setFailed(false), [table])

  const excel = () => {
    try {
      downloadTables([{ name, columns, rows }], `${name}.xlsx`)
      setFailed(false)
    } catch {
      // a cell longer than Excel allows, or not enough memory
      setFailed(true)
    }
  }

  const openInConverter = () => {
    setIncomingWorkbook({ fileName: `${name}.xlsx`, sheets: [tableToSheet(table, name)] })
    router.push('/excel-to-json')
  }

  return (
    <section className="cv-panel" aria-labelledby={`${id}-title`}>
      <header className="cv-panel__head cb-result__head">
        <div>
          <h2 className="cv-panel__title" id={`${id}-title`}>{t('combine.result.title')}</h2>
          <p className="cb-muted" role="status">
            {t('converter.file.rows', { count: rows.length })}, {t('converter.file.columns', { count: columns.length })}
          </p>
        </div>
        <div className="cv-actions">
          <button type="button" className="cv-btn cv-btn--primary" onClick={excel} disabled={empty || tooBig}>
            <DownloadIcon />{t('combine.result.excel')}
          </button>
          {/* without the mark at the start, Excel shows the accents of a CSV file wrongly */}
          <button type="button" className="cv-btn" disabled={empty}
            onClick={() => download(`\ufeff${tableToCsv(table)}`, `${name}.csv`, 'text/csv;charset=utf-8')}>
            <DownloadIcon />{t('combine.result.csv')}
          </button>
          <button type="button" className="cv-btn" onClick={openInConverter} disabled={empty}>
            {t('combine.result.json')}
          </button>
        </div>
      </header>

      <div className="cb-report">
        {tooBig && <p className="cb-warn">{t('combine.result.tooBig')}</p>}
        {failed && <p className="cb-warn" role="alert">{t('combine.result.excelFailed')}</p>}
        {children}
      </div>

      {empty
        ? <p className="cv-empty-note">{t('combine.result.empty')}</p>
        : <>
          <div className="cv-sheet__scroll cb-preview" dir="ltr" tabIndex={0} role="region" aria-label={t('combine.result.preview')}>
            <table className="cv-sheet__table">
              <thead>
                <tr>
                  <th className="cv-sheet__rownum" aria-hidden="true" />
                  {shownColumns.map((c) => <th key={c.letter} scope="col" className="cv-sheet__head" dir="auto" title={c.name}>{c.name}</th>)}
                </tr>
              </thead>
              <tbody>
                {shownRows.map((row, r) => (
                  <tr key={r}>
                    <th className="cv-sheet__rownum" scope="row">{r + 2}</th>
                    {shownColumns.map((c, i) => (
                      <td key={c.letter} dir="auto" className={typeof row[i] === 'number' ? 'is-num' : undefined}>{display(row[i])}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {(rows.length > ROWS || columns.length > COLUMNS) && (
            <p className="cb-preview__foot">
              {rows.length > ROWS && <span>{t('combine.result.firstRows', { shown: ROWS, total: rows.length })}</span>}
              {columns.length > COLUMNS && <span>{t('combine.result.firstColumns', { shown: COLUMNS, total: columns.length })}</span>}
            </p>
          )}
        </>}
    </section>
  )
}

export default Result
