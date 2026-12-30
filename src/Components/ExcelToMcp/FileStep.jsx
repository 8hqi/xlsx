"use client";

import React, { useId, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { EXCEL_EXTENSIONS } from '../../utils/converter'
import { jsonSheets } from '../../utils/mcp/rowCalls'
import { openSource, sourceTable } from '../TableSource/TableSource'

const JSON_FILE = /\.(json|jsonl|ndjson)$/i
const OWN_ERRORS = ['badJson', 'noList', 'longNumbers']

/** File -> { fileName, sheets, active, json? }: each list of a JSON file is one sheet. */
async function openFile(file) {
  if (!JSON_FILE.test(file.name)) return openSource(file)
  return { fileName: file.name, sheets: jsonSheets(await file.text()), active: 0, json: true }
}

/** The file, its sheet and the row of its headers. locked: rows were sent already, the file can't change under them. */
const FileStep = ({ value, locked, onChange }) => {
  const { t } = useTranslation()
  const id = useId()
  const input = useRef(null)
  const latest = useRef(0)
  const [reading, setReading] = useState('')
  const [error, setError] = useState('')
  const [over, setOver] = useState(false)
  const table = sourceTable(value)
  const sheet = value?.sheets[value.active]

  const open = async (file) => {
    const request = ++latest.current
    setError('')
    setReading(file.name)
    try {
      const next = await openFile(file)
      if (request === latest.current) onChange(next, true)
    } catch (e) {
      if (request !== latest.current) return
      setError(OWN_ERRORS.includes(e.code) ? t(`excelToMcp.file.errors.${e.code}`) : t(`converter.errors.${e.code ?? 'unreadable'}`, { name: file.name }))
    } finally {
      if (request === latest.current) setReading('')
    }
  }
  const drop = (e) => {
    e.preventDefault()
    setOver(false)
    if (locked) return
    const { files } = e.dataTransfer
    if (files.length > 1) setError(t('converter.errors.oneFile'))
    else if (files.length === 1) open(files[0])
  }

  return (
    <div className={`em-file${over && !locked ? ' is-over' : ''}`} onDragOver={(e) => { e.preventDefault(); setOver(true) }} onDragLeave={() => setOver(false)} onDrop={drop}>
      <div className="mc-actions">
        {value && (
          <span className="mc-chosen">
            <bdi>{value.fileName}</bdi>
            <span>{t('converter.file.rows', { count: table.rowCount })}, {t('converter.file.columns', { count: table.columns.length })}</span>
          </span>
        )}
        <button type="button" className={`cv-btn${value ? '' : ' cv-btn--primary'}`} disabled={locked || Boolean(reading)} onClick={() => input.current?.click()}>
          {t(value ? 'converter.file.replace' : 'converter.empty.choose')}
        </button>
        {!value && <span className="ax-note">{t('tableSource.drop')}</span>}
      </div>
      {value && (value.sheets.length > 1 || (!value.json && sheet.matrix.length > 1)) && (
        <fieldset className="ax-fields mc-fields em-sheet" disabled={locked}>
          <legend className="visually-hidden">{t('tableSource.sheet')}</legend>
          {value.sheets.length > 1 && (
            <label className="at-field" htmlFor={`${id}-sheet`}><span>{t(value.json ? 'excelToMcp.file.list' : 'tableSource.sheet')}</span>
              <select id={`${id}-sheet`} className="cv-select" value={value.active} onChange={(e) => onChange({ ...value, active: Number(e.target.value) })}>
                {value.sheets.map((s, i) => <option key={`${i}-${s.name}`} value={i}>{s.name}</option>)}
              </select>
            </label>
          )}
          {!value.json && sheet.matrix.length > 1 && (
            <label className="at-field" htmlFor={`${id}-header`}><span>{t('converter.sheet.headerRow')}</span>
              <select id={`${id}-header`} className="cv-select" value={table.headerRow}
                onChange={(e) => onChange({ ...value, sheets: value.sheets.map((s, i) => (i === value.active ? { ...s, headerRow: Number(e.target.value) } : s)) })}>
                {Array.from({ length: Math.min(sheet.matrix.length - 1, 20) }, (_, i) => (
                  <option key={i} value={i}>{t('converter.sheet.rowNumber', { row: i + 1 })}</option>
                ))}
              </select>
            </label>
          )}
        </fieldset>
      )}
      {reading && <p className="ax-note" role="status">{t('converter.empty.reading', { name: reading })}</p>}
      {error && <p className="cv-field-error" role="alert">{error}</p>}
      <input ref={input} type="file" hidden accept={[...EXCEL_EXTENSIONS, '.json', '.jsonl', '.ndjson'].join(',')}
        onChange={(e) => {
          const file = e.target.files?.[0]
          e.target.value = '' // choosing the same file again must work
          if (file) open(file)
        }} />
    </div>
  )
}

export default FileStep
