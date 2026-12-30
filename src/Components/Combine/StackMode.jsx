"use client";

import React, { useDeferredValue, useEffect, useId, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import Names from './Names'
import Result from './Result'
import { STACK_SAMPLE } from './samples'
import { CloseIcon, DownIcon, FileIcon, UpIcon } from '../Converter/icons'
import { EXCEL_EXTENSIONS, newId, sheetView } from '../../utils/converter'
import { stackTables } from '../../utils/combine'
import { readSpreadsheet } from '../../utils/readFile'
import { uniqueName } from '../../utils/table'

// the same file, unchanged since it was read
const signature = (file) => `${file.size}|${file.lastModified}|${file.name}`

// "report-2" before "report-10"
const byName = (a, b) => a.name.localeCompare(b.name, undefined, { numeric: true })

/** Sheets of a file -> items of the list; only the first sheet that holds rows is ticked. */
const toItems = (fileName, sheets, source) => {
  const tables = sheets.map(sheetView)
  const first = tables.findIndex((v) => v.rowCount > 0)
  return sheets.map((sheet, i) => ({
    id: newId('s'), fileName, source, sheet, table: tables[i], severalSheets: sheets.length > 1, checked: i === first,
  }))
}

const StackMode = () => {
  const { t } = useTranslation()
  const id = useId()
  const input = useRef(null)
  const addButton = useRef(null)
  const listEl = useRef(null)
  // the list is also kept in a ref: a series of files being read must see the last one
  const list = useRef([])
  const queue = useRef(Promise.resolve())
  const [items, setItems] = useState([])
  const [reading, setReading] = useState('')
  const [errors, setErrors] = useState([])
  const [over, setOver] = useState(false)
  const [focus, setFocus] = useState(null) // { id, step }: the button that was used to move a sheet
  const [moved, setMoved] = useState('')
  const [addSource, setAddSource] = useState(true)
  const [columnName, setColumnName] = useState('')
  const sourceColumn = useDeferredValue(columnName.trim() || t('combine.stack.sourceDefault'))

  const update = (fn) => {
    list.current = fn(list.current)
    setItems(list.current)
  }

  const read = async (files) => {
    for (const file of files) {
      const source = signature(file)
      if (list.current.some((item) => item.source === source)) {
        setErrors((all) => [...all, { code: 'alreadyAdded', name: file.name }])
        continue
      }
      setReading(file.name)
      try {
        const sheets = await readSpreadsheet(file)
        update((all) => [...all, ...toItems(file.name, sheets, source)])
      } catch (e) {
        setErrors((all) => [...all, { code: e.code === 'notSpreadsheet' ? e.code : 'unreadable', name: file.name }])
      }
    }
    setReading('')
  }

  // one file at a time, also when more are added during the reading: several large ones would fill the memory
  const add = (fileList) => {
    const files = [...fileList].sort(byName)
    if (files.length === 0) return
    setErrors([])
    queue.current = queue.current.then(() => read(files))
  }

  const errorText = ({ code, name }) => {
    if (code === 'alreadyAdded') return t('combine.stack.alreadyAdded', { name })
    return code === 'notSpreadsheet' ? t('converter.errors.notSpreadsheet', { name }) : t('converter.errors.unreadable', { name })
  }

  const patch = (itemId, change) => update((all) => all.map((item) => (item.id === itemId ? { ...item, ...change } : item)))

  const changeHeaderRow = (item, headerRow) => {
    const sheet = { ...item.sheet, headerRow }
    patch(item.id, { sheet, table: sheetView(sheet) })
  }

  const move = (index, step) => {
    const item = items[index]
    update((all) => {
      const next = [...all]
      next.splice(index, 1)
      next.splice(index + step, 0, item)
      return next
    })
    setFocus({ id: item.id, step })
    setMoved(t('combine.stack.moved', { name: titleOf(item), position: index + step + 1, total: items.length }))
  }

  const remove = (itemId) => {
    update((all) => all.filter((item) => item.id !== itemId))
    addButton.current?.focus()
  }

  // a moved row can lose the focus; at the end of the list its button is disabled, so the other one takes it
  useEffect(() => {
    if (!focus) return
    const buttons = [...(listEl.current?.querySelectorAll(`[data-item="${focus.id}"]`) ?? [])]
    const same = buttons.find((b) => Number(b.dataset.step) === focus.step)
    const target = same?.disabled ? buttons.find((b) => !b.disabled) : same
    target?.focus()
  }, [focus])

  const titleOf = (item) => (item.severalSheets ? `${item.fileName} - ${item.sheet.name}` : item.fileName)

  const result = useMemo(() => {
    const used = new Set()
    const sources = items.filter((item) => item.checked).map((item) => {
      // two files of different folders can have the same name
      const label = uniqueName(titleOf(item), used)
      used.add(label)
      return { label, table: item.table }
    })
    return sources.length > 0 ? stackTables(sources, { addSource, sourceColumn }) : null
  }, [items, addSource, sourceColumn])

  // sheets of a workbook that were not ticked when it was opened
  const isOther = (item) => item.severalSheets && !item.checked && item.table.rowCount > 0
  const otherSheets = items.filter(isOther).length

  const drop = (e) => {
    e.preventDefault()
    setOver(false)
    add(e.dataTransfer.files)
  }

  return (
    <div className="cb-work" onDragOver={(e) => { e.preventDefault(); setOver(true) }} onDrop={drop}
      onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setOver(false) }}>
      <section className={`cv-panel cb-files${over ? ' is-over' : ''}`} aria-labelledby={`${id}-files`}>
        <header className="cv-panel__head">
          <h2 className="cv-panel__title" id={`${id}-files`}>{t('combine.stack.files')}</h2>
          {items.length > 0 && (
            <button type="button" className="cv-link" onClick={() => { update(() => []); setErrors([]); addButton.current?.focus() }}>
              {t('combine.stack.clear')}
            </button>
          )}
        </header>

        {items.length > 0 && (
          <ol className="cb-list" ref={listEl}>
            {items.map((item, i) => {
              const title = titleOf(item)
              const noRows = item.table.rowCount === 0
              const headerRows = item.sheet.matrix?.length ?? 0
              return (
                <li key={item.id} className={`cb-item${item.checked ? '' : ' is-off'}`}>
                  <label className="cb-item__pick">
                    <input type="checkbox" className="cv-check" checked={item.checked} disabled={noRows}
                      onChange={(e) => patch(item.id, { checked: e.target.checked })} />
                    <span className="cb-item__text">
                      <strong dir="auto">{item.fileName}</strong>
                      <span>
                        {item.severalSheets && <><bdi>{item.sheet.name}</bdi> · </>}
                        {noRows ? t('combine.stack.emptySheet') : <>{t('converter.file.rows', { count: item.table.rowCount })}, {t('converter.file.columns', { count: item.table.columns.length })}</>}
                      </span>
                    </span>
                  </label>
                  {headerRows > 2 && (
                    <label className="cv-select-label">
                      <span>{t('converter.sheet.headerRow')}</span>
                      <select className="cv-select" value={item.table.headerRow} aria-label={t('combine.stack.headerRowOf', { name: title })}
                        onChange={(e) => changeHeaderRow(item, Number(e.target.value))}>
                        {Array.from({ length: Math.min(headerRows - 1, 20) }, (_, r) => (
                          <option key={r} value={r}>{t('converter.sheet.rowNumber', { row: r + 1 })}</option>
                        ))}
                      </select>
                    </label>
                  )}
                  <span className="cb-item__tools">
                    <button type="button" className="cv-icon-btn" disabled={i === 0} data-item={item.id} data-step="-1"
                      aria-label={t('combine.stack.up', { name: title })} title={t('combine.stack.up', { name: title })} onClick={() => move(i, -1)}>
                      <UpIcon />
                    </button>
                    <button type="button" className="cv-icon-btn" disabled={i === items.length - 1} data-item={item.id} data-step="1"
                      aria-label={t('combine.stack.down', { name: title })} title={t('combine.stack.down', { name: title })} onClick={() => move(i, 1)}>
                      <DownIcon />
                    </button>
                    <button type="button" className="cv-icon-btn"
                      aria-label={t('combine.stack.remove', { name: title })} title={t('combine.stack.remove', { name: title })} onClick={() => remove(item.id)}>
                      <CloseIcon />
                    </button>
                  </span>
                </li>
              )
            })}
          </ol>
        )}
        <p className="visually-hidden" role="status">{moved}</p>

        {otherSheets > 0 && (
          <p className="cb-info" role="status">
            {t('combine.stack.otherSheets', { count: otherSheets })}{' '}
            <button type="button" className="cv-link"
              onClick={() => update((all) => all.map((item) => (isOther(item) ? { ...item, checked: true } : item)))}>
              {t('combine.stack.tickAll')}
            </button>
          </p>
        )}

        <div className="cb-add">
          {items.length === 0 && <span className="cb-add__icon"><FileIcon /></span>}
          <button type="button" ref={addButton} className={items.length === 0 ? 'field-btn' : 'cv-btn'} onClick={() => input.current?.click()}>
            {items.length === 0 ? t('combine.stack.choose') : t('combine.stack.addFiles')}
          </button>
          <span className="cb-muted">{t('combine.stack.drop')}</span>
          {items.length === 0 && (
            <button type="button" className="cv-link" disabled={Boolean(reading)}
              onClick={() => { setErrors([]); update(() => STACK_SAMPLE.flatMap((f) => toItems(f.fileName, f.sheets))) }}>
              {t('converter.empty.sample')}
            </button>
          )}
        </div>
        {reading && <p className="cb-info" role="status">{t('converter.empty.reading', { name: reading })}</p>}
        {errors.length > 0 && (
          <ul className="cb-errors" role="alert">
            {errors.map((e, i) => <li key={i}>{errorText(e)}</li>)}
          </ul>
        )}

        {items.length > 0 && (
          <div className="cb-options">
            <label className="cb-check">
              <input type="checkbox" className="cv-check" checked={addSource} onChange={(e) => setAddSource(e.target.checked)} />
              <span>{t('combine.stack.addSource')}</span>
            </label>
            {addSource && (
              <label className="cv-select-label">
                <span>{t('combine.stack.sourceColumn')}</span>
                <input className="cv-input" dir="auto" value={columnName} placeholder={t('combine.stack.sourceDefault')}
                  onChange={(e) => setColumnName(e.target.value)} />
              </label>
            )}
          </div>
        )}
        <input ref={input} type="file" hidden multiple accept={EXCEL_EXTENSIONS.join(',')}
          onChange={(e) => {
            const files = [...e.target.files]
            e.target.value = '' // choosing the same file again must work
            add(files)
          }} />
      </section>

      {items.length > 0 && !result && <p className="cv-banner" role="status">{t('combine.stack.nothingTicked')}</p>}
      {result && (
        <Result table={result.table} name="combined">
          <StackReport report={result.report} />
        </Result>
      )}
    </div>
  )
}

const StackReport = ({ report }) => {
  const { t } = useTranslation()
  const { sources, uneven } = report
  return (
    <>
      {sources.length === 1 && <p className="cb-info">{t('combine.stack.oneOnly')}</p>}
      {uneven.length > 0 && (
        <p className="cb-warn" role="status">{t('combine.stack.uneven', { count: uneven.length })} <Names names={uneven} /></p>
      )}
      <ul className="cb-sources">
        {sources.map((s) => (
          <li key={s.label}>
            <p><strong dir="auto">{s.label}</strong> <span className="cb-muted">{t('combine.stack.rowsAdded', { count: s.rows })}</span></p>
            {s.missing.length > 0 && <p>{t('combine.stack.missing')} <Names names={s.missing} /></p>}
            {s.only.length > 0 && <p>{t('combine.stack.only')} <Names names={s.only} /></p>}
            {s.respelled.length > 0 && (
              <p className="cb-muted">{t('combine.stack.respelled')} <Names names={s.respelled.map(({ from, to }) => `${from} = ${to}`)} /></p>
            )}
          </li>
        ))}
      </ul>
      <p className="cb-muted">{t('combine.stack.rule')}</p>
    </>
  )
}

export default StackMode
