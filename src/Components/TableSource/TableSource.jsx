"use client";

import React, { useId, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { EXCEL_EXTENSIONS, sheetView } from '../../utils/converter'
import { readSpreadsheet } from '../../utils/readFile'
import { FileIcon } from '../Converter/icons'
import './table-source.css'

/** The table of a source: { name, columns, rows, headerRow, rowCount }, or null when there is none. */
export const sourceTable = (source) => (source ? sheetView(source.sheets[source.active]) : null)

/** File -> source { fileName, sheets, active }: the first sheet that holds rows is active. */
export async function openSource(file) {
  const sheets = await readSpreadsheet(file)
  return { fileName: file.name, sheets, active: Math.max(0, sheets.findIndex((s) => sheetView(s).rowCount > 0)) }
}

/**
 * Chooses a file, one of its sheets and the row of its headers. A file can be dropped on it.
 * value: { fileName, sheets, active } or null; onChange(value) receives the next one.
 */
const TableSource = ({ label, value, onChange, children }) => {
  const { t } = useTranslation()
  const id = useId()
  const input = useRef(null)
  const latest = useRef(0)
  const [reading, setReading] = useState('')
  const [error, setError] = useState('')
  const [over, setOver] = useState(false)
  const table = sourceTable(value)

  const open = async (file) => {
    const request = ++latest.current
    setError('')
    setReading(file.name)
    try {
      const source = await openSource(file)
      // another file was chosen while this one was being read
      if (request === latest.current) onChange(source)
    } catch (e) {
      if (request === latest.current) setError(t(`converter.errors.${e.code}`, { name: file.name }))
    } finally {
      if (request === latest.current) setReading('')
    }
  }

  const drop = (e) => {
    e.preventDefault()
    e.stopPropagation()
    setOver(false)
    const files = e.dataTransfer.files
    if (files.length > 1) setError(t('converter.errors.oneFile'))
    else if (files.length === 1) open(files[0])
  }

  const headerRows = value?.sheets[value.active].matrix?.length ?? 0

  return (
    <section className={`ts${over ? ' is-over' : ''}${value ? ' has-file' : ''}`} aria-labelledby={`${id}-label`}
      onDragOver={(e) => { e.preventDefault(); setOver(true) }} onDragLeave={() => setOver(false)} onDrop={drop}>
      <h2 className="ts__label" id={`${id}-label`}>{label}</h2>
      {value
        ? <>
          <div className="ts__file">
            <FileIcon />
            <span className="ts__text">
              <strong dir="auto">{value.fileName}</strong>
              <span>{t('converter.file.rows', { count: table.rowCount })}, {t('converter.file.columns', { count: table.columns.length })}</span>
            </span>
            <button type="button" className="cv-link" onClick={() => input.current?.click()}>{t('converter.file.replace')}</button>
          </div>
          <div className="ts__options">
            {value.sheets.length > 1 && (
              <label className="cv-select-label">
                <span>{t('tableSource.sheet')}</span>
                <select className="cv-select" value={value.active} onChange={(e) => onChange({ ...value, active: Number(e.target.value) })}>
                  {value.sheets.map((s, i) => <option key={`${i}-${s.name}`} value={i}>{s.name}</option>)}
                </select>
              </label>
            )}
            {headerRows > 1 && (
              <label className="cv-select-label">
                <span>{t('converter.sheet.headerRow')}</span>
                <select className="cv-select" value={table.headerRow}
                  onChange={(e) => onChange({
                    ...value,
                    sheets: value.sheets.map((s, i) => (i === value.active ? { ...s, headerRow: Number(e.target.value) } : s)),
                  })}>
                  {Array.from({ length: Math.min(headerRows - 1, 20) }, (_, i) => (
                    <option key={i} value={i}>{t('converter.sheet.rowNumber', { row: i + 1 })}</option>
                  ))}
                </select>
              </label>
            )}
            {children}
          </div>
        </>
        : <div className="ts__empty">
          <button type="button" className="field-btn" onClick={() => input.current?.click()} disabled={Boolean(reading)}>
            {t('converter.empty.choose')}
          </button>
          <span>{t('tableSource.drop')}</span>
        </div>}
      {reading && <p className="ts__status" role="status">{t('converter.empty.reading', { name: reading })}</p>}
      {error && <p className="cv-field-error" role="alert">{error}</p>}
      <input ref={input} type="file" hidden accept={EXCEL_EXTENSIONS.join(',')}
        onChange={(e) => {
          const file = e.target.files?.[0]
          e.target.value = '' // choosing the same file again must work
          if (file) open(file)
        }} />
    </section>
  )
}

export default TableSource
