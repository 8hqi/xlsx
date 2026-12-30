"use client";

import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { EXCEL_EXTENSIONS, sheetView } from '../../utils/converter'
import {
  changeType, cleanFake, fieldErrors, fieldSamples, fieldsFromJson, fieldsFromTable, generateItems, hasLists, itemsToRows, keyFor, MAX_FIELDS, MAX_ITEMS, MAX_ROWS,
  newField, PRESET_IDS, presetFields, REGION_IDS,
} from '../../utils/fakeData'
import { makeFile } from '../../utils/fakeFile'
import { readSpreadsheet } from '../../utils/readFile'
import { useSessionState } from '../../utils/useSessionState'
import Mascot from '../Mascot'
import { DownloadIcon } from '../Converter/icons'
import MappingsMenu from '../Converter/MappingsMenu'
import { SharedBanner, useSharedStructure } from '../Converter/SharedStructure'
import FieldRow from './FieldRow'
import Preview from './Preview'
import '../Converter/converter.css'
import '../field.css'
import '../field-app.css'
import './fake-data.css'

const PREVIEW = 20
const VALIDATORS = { cleanFake }
// fields added in one click, already named
const QUICK = ['id', 'firstName', 'lastName', 'email', 'phone', 'city', 'company', 'product', 'decimal', 'date', 'boolean', 'oneOf']
// what each ready-made structure holds: its first keys, without what is inside them
const CONTENTS = Object.fromEntries(PRESET_IDS.map((preset) => [preset, [...new Set(presetFields(preset).map(({ key }) => key.split(/[.[]/)[0]))].filter((key) => key !== 'id').slice(0, 2)]))
const FORMATS = [['xlsx', 'Excel'], ['csv', 'CSV'], ['json', 'JSON']]
const newSeed = () => Math.floor(Math.random() * 1e9)
const wholeIn = (text, min, max) => /^\d+$/.test(String(text).trim()) && Number(text) >= min && Number(text) <= max

const save = (blob, name) => {
  const url = URL.createObjectURL(blob)
  Object.assign(document.createElement('a'), { href: url, download: name }).click()
  setTimeout(() => URL.revokeObjectURL(url), 10000)
}

const FakeData = () => {
  const { t, i18n } = useTranslation()
  const id = useId()
  const [initial] = useState(() => ({
    name: 'customers',
    fields: presetFields('customers'),
    rows: '100',
    region: { ar: 'ar', fr: 'ma' }[i18n.resolvedLanguage] ?? 'us',
    listMin: '1',
    listMax: '3',
    seed: newSeed(),
  }))
  const [state, setState] = useSessionState('fakeData', initial)
  const { name, fields, rows, region, listMin, listMax, seed } = state
  const [notice, setNotice] = useState(null) // { text, error, undo } about the last structure opened
  const [making, setMaking] = useState('')
  const [failed, setFailed] = useState('')
  const [over, setOver] = useState(false)
  const [added, setAdded] = useState(null) // id of the field added in one click, shown for a moment
  const input = useRef(null)
  const list = useRef(null)
  const reading = useRef(0)
  const abort = useRef(null)
  const focusNew = useRef(false)

  useEffect(() => () => abort.current?.abort(), [])
  useEffect(() => {
    if (!focusNew.current) return
    focusNew.current = false
    list.current?.querySelector('li:last-child input')?.focus()
  }, [fields.length])

  const set = (patch) => { setState((s) => ({ ...s, ...patch })); setFailed('') }
  const setFields = (change) => { setState((s) => ({ ...s, fields: change(s.fields) })); setFailed('') }

  const errors = useMemo(() => fieldErrors(fields), [fields])
  const lists = useMemo(() => hasLists(fields), [fields])
  const rowsError = !wholeIn(rows, 1, MAX_ROWS)
  const listError = lists && (!wholeIn(listMin, 0, MAX_ITEMS) || !wholeIn(listMax, 0, MAX_ITEMS) || Number(listMin) > Number(listMax))
  const wrong = Object.keys(errors).length
  const ready = fields.length > 0 && wrong === 0 && !rowsError && !listError

  const settings = useMemo(() => ({ rows: Number(rows), seed, region, listMin: Number(listMin), listMax: Number(listMax) }),
    [rows, seed, region, listMin, listMax])
  // the fields that are right are shown while the others are being written
  const good = useMemo(() => fields.filter((f) => !errors[f.id]), [fields, errors])
  const preview = useMemo(() => {
    if (good.length === 0 || rowsError || listError) return null
    const items = generateItems(good, { ...settings, rows: Math.min(PREVIEW, settings.rows) })
    return { items, table: itemsToRows(good, items) }
  }, [good, settings, rowsError, listError])
  const samples = useMemo(() => (preview ? fieldSamples(good, preview.table) : {}), [good, preview])
  // nothing written yet: not a mistake, the page tells how to begin
  const blank = fields.every((f) => !f.key.trim())

  // a structure replaces the one on screen: it can be taken back
  const openStructure = (next, nextName, text, settings = {}) => {
    const undo = { fields, name, rows, region, listMin, listMax }
    set({ ...settings, fields: next, name: nextName })
    setNotice({ text, undo })
  }

  // one of the account, checked like the ones of a link: an older version of the page may have saved it
  const applySaved = (data, savedName) => {
    const clean = cleanFake(data)
    if (clean) openStructure(clean.fields, savedName, t('fakeData.open.preset', { name: savedName }), clean.settings)
    else setNotice({ text: t('share.errors.invalid'), error: true })
  }
  const shared = useSharedStructure('fake', VALIDATORS)
  const applyShared = () => {
    applySaved(shared.data, shared.name)
    shared.dismiss()
  }
  const getData = useCallback(() => ({ fields: fields.map(({ id: _, ...field }) => field), settings: { rows, region, listMin, listMax } }),
    [fields, rows, region, listMin, listMax])

  const openFile = async (file) => {
    const request = ++reading.current
    setNotice({ text: t('converter.empty.reading', { name: file.name }) })
    const problem = (text) => { if (request === reading.current) setNotice({ text, error: true }) }
    let found
    try {
      if (/\.json$/i.test(file.name)) {
        found = fieldsFromJson(JSON.parse((await file.text()).replace(/^\ufeff/, '')))
      } else {
        const views = (await readSpreadsheet(file)).map(sheetView)
        const view = views.find((v) => v.columns.length > 0)
        found = view && fieldsFromTable(view)
      }
    } catch (e) {
      return problem(e.code === 'notSpreadsheet' ? t('fakeData.open.wrongFile', { name: file.name }) : t('fakeData.open.unreadable', { name: file.name }))
    }
    if (request !== reading.current) return
    if (!found?.fields.length) return problem(t('fakeData.open.noFields', { name: file.name }))
    openStructure(found.fields, file.name.replace(/\.[^.]+$/, '').slice(0, 60) || 'data', [
      t('fakeData.open.done', { name: file.name, count: found.fields.length }),
      found.left > 0 && t('fakeData.open.left', { count: found.left }),
    ].filter(Boolean).join(' '))
  }

  const change = (next) => setFields((all) => all.map((f) => {
    if (f.id !== next.id) return f
    // a field without a name takes the one of its type
    return next.type !== f.type && !next.key.trim() ? { ...next, key: keyFor(next.type, all) } : next
  }))
  // takes the place of an unnamed last field
  const addQuick = (type) => {
    const last = fields.at(-1)
    const key = keyFor(type, fields)
    const next = last && !last.key.trim() ? { ...changeType(last, type), key } : newField(key, type)
    setFields((all) => [...all.filter((f) => f.id !== next.id), next])
    setAdded(next.id)
  }

  // by id: a row is not drawn again when only its place changed
  const move = (fieldId, step) => setFields((all) => {
    const next = [...all]
    const index = next.findIndex((f) => f.id === fieldId)
    next.splice(index + step, 0, ...next.splice(index, 1))
    return next
  })

  const generate = async (format) => {
    abort.current?.abort()
    const controller = new AbortController()
    abort.current = controller
    setMaking(format)
    setFailed('')
    try {
      const blob = await makeFile(fields, settings, format, controller.signal)
      if (!controller.signal.aborted) save(blob, `${name}-fake.${format}`)
    } catch (e) {
      if (!controller.signal.aborted) setFailed(e.code === 'excelRows' ? 'excelRows' : 'failed')
    } finally {
      if (abort.current === controller) setMaking('')
    }
  }

  const drop = (e) => {
    e.preventDefault()
    setOver(false)
    if (e.dataTransfer.files.length > 1) setNotice({ text: t('converter.errors.oneFile'), error: true })
    else if (e.dataTransfer.files.length === 1) openFile(e.dataTransfer.files[0])
  }

  return (
    <main className={`field cv cv--field fd${over ? ' is-over' : ''}`} onDrop={drop}
      onDragOver={(e) => { if (e.dataTransfer.types.includes('Files')) { e.preventDefault(); setOver(true) } }}
      onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setOver(false) }}>
      <header className="fd-intro">
        <div>
          <h1 className="field-title fd-title">{t('fakeData.title')}</h1>
          <p className="field-text">{t('fakeData.text')}</p>
        </div>
        <span className="fd-saved"><MappingsMenu kind="fake" className="cv-btn" label={t('fakeData.open.save')} defaultName={name} getData={getData} onApply={applySaved} disabled={fields.length === 0} /></span>
      </header>

      <SharedBanner shared={shared} onApply={applyShared} applyLabel={t('fakeData.open.use')} />

      <div className="fd-start" role="group" aria-label={t('fakeData.open.label')}>
        {PRESET_IDS.map((preset) => (
          <button key={preset} type="button" className="fd-tile" onClick={() => openStructure(presetFields(preset), preset, t('fakeData.open.preset', { name: t(`fakeData.presets.${preset}`) }))}>
            <strong>{t(`fakeData.presets.${preset}`)}</strong>
            <bdi dir="ltr">{CONTENTS[preset].join(', ')}…</bdi>
          </button>
        ))}
        <button type="button" className="fd-tile" onClick={() => openStructure([newField('')], 'data', t('fakeData.open.blankDone'))}>
          <strong>{t('fakeData.open.blank')}</strong>
          <span>{t('fakeData.open.blankText')}</span>
        </button>
        <button type="button" className="fd-tile" title={t('fakeData.open.fileHint')} onClick={() => input.current?.click()}>
          <strong>{t('fakeData.open.file')}</strong>
          <span>{t('fakeData.open.fileText')}</span>
        </button>
        <input ref={input} type="file" hidden accept={[...EXCEL_EXTENSIONS, '.json'].join(',')}
          onChange={(e) => {
            const file = e.target.files?.[0]
            e.target.value = '' // choosing the same file again must work
            if (file) openFile(file)
          }} />
      </div>
      <div role="status">
        {notice && (
          <p className={`fd-notice${notice.error ? ' is-error' : ''}`}>
            {notice.text}
            {notice.undo && <button type="button" className="cv-link" onClick={() => { set(notice.undo); setNotice(null) }}>{t('fakeData.open.undo')}</button>}
          </p>
        )}
      </div>

      <div className="fd-work">
        <section className="cv-panel" aria-labelledby={`${id}-fields`}>
          <header className="cv-panel__head">
            <h2 className="cv-panel__title" id={`${id}-fields`}>{t('fakeData.fields.title')}</h2>
            <span className="fd-muted" role="status">{t('fakeData.fields.count', { count: fields.length })}</span>
          </header>
          <ol className="fd-fields" ref={list}>
            {fields.map((field, i) => (
              <FieldRow key={field.id} field={field} error={errors[field.id]} first={i === 0} last={i === fields.length - 1}
                sample={samples[field.id]} isNew={added === field.id} onChange={change}
                onMove={(step) => move(field.id, step)}
                onRemove={() => setFields((all) => all.filter((f) => f.id !== field.id))} />
            ))}
          </ol>
          <div className="fd-add">
            <p id={`${id}-quick`}>{t('fakeData.fields.quick')}</p>
            <div className="fd-quick" role="group" aria-labelledby={`${id}-quick`}>
              {QUICK.map((type) => (
                <button key={type} type="button" disabled={fields.length >= MAX_FIELDS} onClick={() => addQuick(type)}>{t(`fakeData.types.${type}`)}</button>
              ))}
            </div>
            <button type="button" className="cv-btn" disabled={fields.length >= MAX_FIELDS}
              onClick={() => { focusNew.current = true; setFields((all) => [...all, newField('')]) }}>
              {t('fakeData.fields.add')}
            </button>
          </div>
          <p className="fd-help fd-help--end">{t('fakeData.fields.help')} <code dir="ltr">address.city</code> <code dir="ltr">items[].price</code></p>
        </section>

        <section className="cv-panel fd-result" aria-labelledby={`${id}-data`}>
          <header className="cv-panel__head">
            <h2 className="cv-panel__title" id={`${id}-data`}>{t('fakeData.result.title')}</h2>
          </header>
          <div className="fd-settings">
            <label>
              <span>{t('fakeData.settings.rows')}</span>
              <input className="cv-input fd-short" inputMode="numeric" dir="ltr" value={rows} aria-invalid={rowsError || undefined}
                aria-describedby={rowsError ? `${id}-rows` : undefined} onChange={(e) => set({ rows: e.target.value })} />
            </label>
            <label>
              <span>{t('fakeData.settings.region')}</span>
              <select className="cv-select" value={region} onChange={(e) => set({ region: e.target.value })}>
                {REGION_IDS.map((r) => <option key={r} value={r}>{t(`fakeData.regions.${r}`)}</option>)}
              </select>
            </label>
            {lists && (
              <fieldset>
                <legend>{t('fakeData.settings.lists')}</legend>
                <input className="cv-input fd-tiny" inputMode="numeric" dir="ltr" aria-label={t('fakeData.options.min')} value={listMin}
                  aria-invalid={listError || undefined} onChange={(e) => set({ listMin: e.target.value })} />
                <span aria-hidden="true">–</span>
                <input className="cv-input fd-tiny" inputMode="numeric" dir="ltr" aria-label={t('fakeData.options.max')} value={listMax}
                  aria-invalid={listError || undefined} onChange={(e) => set({ listMax: e.target.value })} />
              </fieldset>
            )}
            <button type="button" className="cv-btn" disabled={!ready} onClick={() => set({ seed: newSeed() })}>{t('fakeData.settings.again')}</button>
          </div>
          {rowsError && <p className="cv-field-error fd-line" id={`${id}-rows`} role="alert">{t('fakeData.settings.rowsError', { max: MAX_ROWS.toLocaleString(i18n.resolvedLanguage) })}</p>}
          {listError && <p className="cv-field-error fd-line" role="alert">{t('fakeData.settings.listError', { max: MAX_ITEMS })}</p>}

          <div className="fd-downloads">
            {FORMATS.map(([format, label]) => (
              <button key={format} type="button" className="cv-btn cv-btn--primary" disabled={!ready || Boolean(making)} onClick={() => generate(format)}>
                <DownloadIcon />{t('fakeData.result.download', { format: label })}
              </button>
            ))}
          </div>
          <div role="status">
            {making && (
              <p className="fd-line fd-muted">
                {t('fakeData.result.making')}{' '}
                <button type="button" className="cv-link" onClick={() => abort.current?.abort()}>{t('fakeData.result.stop')}</button>
              </p>
            )}
          </div>
          {failed && <p className="cv-field-error fd-line" role="alert">{t(`fakeData.result.${failed}`)}</p>}

          {preview && wrong > 0 && <p className="fd-line fd-todo">{t('fakeData.result.wrong', { count: wrong })}</p>}

          {preview
            ? <Preview {...preview} total={settings.rows} lists={lists} />
            : (
              <div className="fd-none">
                <Mascot pose="empty" motion="none" className="fd-none__mascot" />
                <p>{blank ? t('fakeData.result.noFields') : rowsError || listError ? t('fakeData.result.settings') : t('fakeData.result.wrong', { count: wrong })}</p>
              </div>
            )}
          <p className="fd-help fd-help--end">{t('fakeData.result.note')}</p>
        </section>
      </div>
    </main>
  )
}

export default FakeData
