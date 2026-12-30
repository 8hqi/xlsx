"use client";

import React, { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'

const PAGE = 100

const display = (v) => (v === null || v === undefined ? '' : String(v))

const CellInput = ({ value, label, onSave, onCancel }) => {
  const [text, setText] = useState(display(value))
  const closed = useRef(false)
  const close = (fn) => {
    // Enter and Escape remove the input, which would also blur it
    if (closed.current) return
    closed.current = true
    fn()
  }
  // a one-line input would remove the line breaks of the cell
  const lines = display(value).includes('\n')
  const Tag = lines ? 'textarea' : 'input'
  const save = (focusBack) => close(() => (text === display(value) ? onCancel(focusBack) : onSave(text, focusBack)))
  return (
    <Tag className="cv-input cv-sheet__input" rows={lines ? 3 : undefined} value={text} aria-label={label} autoFocus dir="auto"
      onFocus={(e) => e.target.select()}
      onChange={(e) => setText(e.target.value)}
      onKeyDown={(e) => {
        e.stopPropagation()
        if (e.key === 'Enter' && !(lines && e.shiftKey)) { e.preventDefault(); save(true) }
        if (e.key === 'Escape') { e.preventDefault(); close(() => onCancel(true)) }
      }}
      onBlur={() => save(false)} />
  )
}

/**
 * The spreadsheet, with an extra header row showing the JSON key every column ends up under.
 * Ticking a column header selects its key in the structure.
 * The sheet shown is the cleaned one: origins gives the row of the file each of its rows comes from.
 * issues: Map of "row:column" -> problems, told by describe(problem); shown: the only rows to list, or null for all.
 * A cell is edited with a double click, Enter or F2; rawValue(row, column) is its value before cleaning.
 */
const Sheet = ({ sheet, fields, selected, onToggle, sheets, active, onSheetChange, headerRows = 0, onHeaderRowChange,
  origins, issues, describe, shown, editableColumns = 0, rawValue, onEdit }) => {
  const { t } = useTranslation()
  const [limit, setLimit] = useState(PAGE)
  const [cursor, setCursor] = useState([0, 0]) // [line, column] of the cell reached with Tab, moved by the arrows
  const [editing, setEditing] = useState(null) // "row:column"
  const body = useRef(null)
  const figure = useRef(null)
  const total = shown ? shown.length : sheet.rows.length
  const lines = shown ? shown.slice(0, limit) : Array.from({ length: Math.min(limit, total) }, (_, r) => r)
  const at = [Math.min(cursor[0], Math.max(0, lines.length - 1)), Math.min(cursor[1], sheet.columns.length - 1)]

  // the rows changed (another sheet, step or filter): the cell being edited may be another one now
  useEffect(() => { setEditing(null) }, [sheet.name, origins, shown])

  const focusCell = (line, column) => {
    setCursor([line, column])
    body.current?.rows[line]?.cells[column + 1]?.focus()
  }

  const onCellKey = (e) => {
    if (e.target.tagName !== 'TD') return
    // from the cell itself: the state may be one key behind when keys follow each other quickly
    const line = e.target.parentNode.sectionRowIndex
    const column = e.target.cellIndex - 1
    const step = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] }[e.key]
    if (step) {
      e.preventDefault()
      const next = [line + step[0], column + step[1]]
      if (next[0] >= 0 && next[0] < lines.length && next[1] >= 0 && next[1] < sheet.columns.length) focusCell(...next)
    } else if ((e.key === 'Enter' || e.key === 'F2') && onEdit && column < editableColumns) {
      e.preventDefault()
      setEditing(`${lines[line]}:${column}`)
    }
  }

  const stopEditing = (line, column, focusBack) => {
    setEditing(null)
    // a corrected row may leave the list (only the problems are shown): the nearest one takes the focus
    if (focusBack) requestAnimationFrame(() => {
      const last = (body.current?.rows.length ?? 0) - 1
      if (last < 0) figure.current?.focus()
      else focusCell(Math.min(line, last), column)
    })
  }

  const isPicked = (i) => selected.has(fields.get(i)?.id)

  return (
    <figure ref={figure} tabIndex={-1} className="cv-sheet" aria-label={t('converter.sheet.label', { name: sheet.name })}>
      <div className="cv-sheet__scroll" dir="ltr">
        <table className="cv-sheet__table">
          <thead>
            <tr className="cv-sheet__keys">
              <th className="cv-sheet__corner" scope="row">{t('converter.sheet.jsonRow')}</th>
              {sheet.columns.map((col, i) => {
                const field = fields.get(i)
                return (
                  <th key={col.letter} className={isPicked(i) ? 'is-picked' : undefined}>
                    {field?.include
                      ? <code className="cv-path">{field.path.map((k, n) => (
                        <React.Fragment key={n}>
                          {n > 0 && <span className="cv-path__dot">.</span>}
                          <span className={n < field.path.length - 1 ? 'cv-path__parent' : undefined}>{k}{field.lists?.includes(n) && '[]'}</span>
                        </React.Fragment>
                      ))}</code>
                      : <span className="cv-path cv-path--out">{t('converter.sheet.notIncluded')}</span>}
                  </th>
                )
              })}
            </tr>
            <tr className="cv-sheet__letters" aria-hidden="true">
              <th className="cv-sheet__corner" />
              {sheet.columns.map((col, i) => (
                <th key={col.letter} className={isPicked(i) ? 'is-picked' : undefined}>{col.letter}</th>
              ))}
            </tr>
            <tr>
              <th className="cv-sheet__rownum" aria-hidden="true">{sheet.headerRow + 1}</th>
              {sheet.columns.map((col, i) => {
                const field = fields.get(i)
                return (
                  <th key={col.letter} scope="col"
                    className={`cv-sheet__head${isPicked(i) ? ' is-picked' : ''}${field?.include ? '' : ' is-out'}`}>
                    <label className="cv-sheet__toggle">
                      <input
                        type="checkbox"
                        checked={isPicked(i)}
                        onChange={() => field && onToggle(field.id)}
                        aria-label={t('converter.sheet.selectColumn', { name: col.name })}
                      />
                      <span>{col.name}</span>
                    </label>
                  </th>
                )
              })}
            </tr>
          </thead>
          <tbody ref={body} onKeyDown={onCellKey}>
            {lines.map((r, line) => {
              const row = sheet.rows[r]
              return <tr key={r}>
                <th className="cv-sheet__rownum" scope="row">{sheet.headerRow + (origins?.[r] ?? r) + 2}</th>
                {row.map((cell, i) => {
                  const key = `${r}:${i}`
                  const problems = issues?.get(key)?.map(describe).join(' ')
                  return <td key={i}
                    tabIndex={line === at[0] && i === at[1] ? 0 : -1}
                    title={problems || undefined}
                    onFocus={(e) => e.target.tagName === 'TD' && setCursor([line, i])}
                    onDoubleClick={() => onEdit && i < editableColumns && setEditing(key)}
                    className={[isPicked(i) && 'is-picked', fields.get(i)?.include === false && 'is-out', typeof cell === 'number' && 'is-num', problems && 'has-problem'].filter(Boolean).join(' ') || undefined}>
                    {editing === key
                      ? <CellInput value={rawValue ? rawValue(r, i) : cell}
                        label={t('converter.sheet.editCell', { column: sheet.columns[i].name, row: sheet.headerRow + (origins?.[r] ?? r) + 2 })}
                        onSave={(text, back) => { stopEditing(line, i, back); onEdit(r, i, text) }}
                        onCancel={(back) => stopEditing(line, i, back)} />
                      : <>
                        {display(cell)}
                        {problems && <span className="visually-hidden"> {problems}</span>}
                      </>}
                  </td>
                })}
              </tr>
            })}
          </tbody>
        </table>
      </div>

      <figcaption className="cv-sheet__foot">
        <div className="cv-sheet__tabs" role="tablist" aria-label={t('converter.file.sheets')}>
          {sheets.map((s, i) => (
            <button
              key={`${i}-${s.name}`}
              type="button"
              role="tab"
              aria-selected={i === active}
              className="cv-sheet__tab"
              onClick={() => { setLimit(PAGE); onSheetChange(i) }}
              title={t('converter.file.rows', { count: s.rows ? s.rows.length : Math.max(0, (s.matrix?.length ?? 1) - (s.headerRow ?? 0) - 1) })}
            >
              {s.name}
            </button>
          ))}
        </div>
        {headerRows > 1 && onHeaderRowChange && (
          <label className="cv-sheet__header-row">
            <span>{t('converter.sheet.headerRow')}</span>
            <select className="cv-select" value={sheet.headerRow} onChange={(e) => onHeaderRowChange(Number(e.target.value))}>
              {Array.from({ length: Math.min(headerRows - 1, 20) }, (_, i) => (
                <option key={i} value={i}>{t('converter.sheet.rowNumber', { row: i + 1 })}</option>
              ))}
            </select>
          </label>
        )}
        <div className="cv-sheet__count">
          {total > lines.length && (
            <>
              <span>{t('converter.sheet.shown', { shown: lines.length, total })}</span>
              <button type="button" className="cv-link" onClick={() => setLimit((l) => l + PAGE)}>
                {t('converter.sheet.showMore')}
              </button>
            </>
          )}
        </div>
      </figcaption>
    </figure>
  )
}

export default Sheet
