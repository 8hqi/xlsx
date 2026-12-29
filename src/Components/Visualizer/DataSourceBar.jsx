"use client";

import { useId, useRef, useState } from 'react'
import { readExcelFile } from '../Drag&Drop/DropExcelFile'
import { validateFile } from '../CommanFunctions'
import { EXAMPLE_JSON } from './examples'
import { useTranslation } from 'react-i18next'
import Mascot from '../Mascot'
import FormScene from '../scene3d/FormScene'
import { OBJECT_FRAME, OBJECT_SLOTS, objectScene } from '../scene3d/objectScene'

const ACCEPT = '.json,.xlsx,.xlsm,.xlsb,.xls,.xlam'

const describe = (data, t) => {
  if (data === null || data === undefined) return t('visualizer.noData')
  if (Array.isArray(data)) return t('visualizer.arrayOf', { count: data.length })
  if (typeof data === 'object') return t('visualizer.objectWith', { count: Object.keys(data).length })
  return t('visualizer.value', { value: String(data).slice(0, 40) })
}

/** Loads the data shown by the visualizer: JSON or Excel file, pasted JSON, or the sample. */
export const useDataSource = (setData) => {
  const { t } = useTranslation()
  const inputRef = useRef()
  const [pasting, setPasting] = useState(false)
  const [text, setText] = useState('')
  const [error, setError] = useState('')

  const loadFile = (file) => {
    if (!file) return
    setError('')
    if (/\.json$/i.test(file.name)) {
      const reader = new FileReader()
      reader.onload = () => {
        try {
          setData(JSON.parse(reader.result))
        } catch (e) {
          setError(t('errors.invalidJson', { message: e.message }))
        }
      }
      reader.readAsText(file)
    } else if (validateFile(file.name)) {
      readExcelFile(file).then(setData).catch(() => setError(t('errors.excelRead')))
    } else {
      setError(t('dropzone.extensionNotSupported'))
    }
  }

  const applyPaste = () => {
    try {
      setData(JSON.parse(text))
      setPasting(false)
      setText('')
      setError('')
    } catch (e) {
      setError(t('errors.invalidJson', { message: e.message }))
    }
  }

  const fileInput = (
    <input
      ref={inputRef}
      type="file"
      accept={ACCEPT}
      hidden
      onChange={(e) => {
        loadFile(e.target.files[0])
        e.target.value = ''
      }}
    />
  )

  return {
    fileInput, loadFile, applyPaste, error, setError, pasting, setPasting, text, setText,
    openFile: () => inputRef.current?.click(),
    loadSample: () => { setError(''); setData(EXAMPLE_JSON) },
  }
}

const PasteForm = ({ source }) => {
  const { t } = useTranslation()
  const id = useId()
  return (
    <form className="field-card viz-paste" onSubmit={(e) => { e.preventDefault(); source.applyPaste() }}>
      <label htmlFor={`${id}-json`} className="viz-paste__label">{t('visualizer.pasteJson')}</label>
      <textarea
        id={`${id}-json`}
        className="viz-paste__area"
        dir="ltr"
        spellCheck="false"
        autoFocus
        placeholder='[{"id": 1, "name": "..."}]'
        value={source.text}
        aria-invalid={source.error ? true : undefined}
        onChange={(e) => { source.setText(e.target.value); source.setError('') }}
      />
      <div className="viz-paste__actions">
        <button type="button" className="field-btn field-btn--light" onClick={() => { source.setPasting(false); source.setError('') }}>
          {t('apiTester.cancel')}
        </button>
        <button type="submit" className="field-btn" disabled={!source.text.trim()}>{t('common.load')}</button>
      </div>
    </form>
  )
}

/** No data yet: what the visualizer does, the ways to load data, and the sample as a 3D object. */
export const VisualizerOpen = ({ source, onSql }) => {
  const { t } = useTranslation()
  const scene = objectScene(EXAMPLE_JSON[0], t)
  return (
    <section className="field-open">
      <div className="field-open__intro">
        <h1 className="field-title">{t('visualizer.empty.title')}</h1>
        <p className="field-text">{t('visualizer.empty.text')}</p>
        {source.pasting
          ? <PasteForm source={source} />
          : <div className="field-actions field-open__actions">
            <button type="button" className="field-btn" onClick={source.openFile}>{t('visualizer.openFile')}</button>
            <button type="button" className="field-btn field-btn--light" onClick={() => { source.setPasting(true); source.setError('') }}>
              {t('visualizer.pasteJson')}
            </button>
            <button type="button" className="field-open__sample" onClick={source.loadSample}>{t('visualizer.loadSample')}</button>
          </div>}
        {!source.pasting && (
          <p className="viz-open__sql">
            <button type="button" className="field-open__sample" onClick={onSql}>{t('visualizer.empty.fromSql')}</button>
          </p>
        )}
        {source.error && <p className="field-open__error" role="alert">{source.error}</p>}
      </div>
      <div className="field-open__scene">
        <Mascot pose={source.error ? 'error' : 'main'} motion="none" className="field-open__mascot" />
        <FormScene names={OBJECT_SLOTS} labels={scene.labels} fields={scene.fields} focus={null}
          status={source.error ? 'error' : 'idle'} frame={OBJECT_FRAME} />
      </div>
      {source.fileInput}
    </section>
  )
}

const GraphIcon = () => (
  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
    <rect x="3" y="4" width="7" height="6" rx="1.5" />
    <rect x="14" y="14" width="7" height="6" rx="1.5" />
    <path d="M10 7h3a2 2 0 0 1 2 2v5" />
  </svg>
)

/** Data loaded: what it is, and the ways to replace or clear it. */
const DataSourceBar = ({ data, setData, source }) => {
  const { t } = useTranslation()
  const loaded = data !== null && data !== undefined
  return (
    <>
      <header className="cv-bar">
        <div className="cv-file">
          <span className="cv-file__icon"><GraphIcon /></span>
          <div className="cv-file__text">
            <h1 className="cv-file__name">{t('nav.visualizer')}</h1>
            <p className="cv-file__meta">{describe(data, t)}, {t('visualizer.dropHint')}</p>
          </div>
        </div>
        <div className="cv-bar__edit">
          <button type="button" className="cv-btn cv-btn--quiet" onClick={source.openFile}>{t('visualizer.openFile')}</button>
          <button type="button" className="cv-btn cv-btn--quiet" aria-expanded={source.pasting}
            onClick={() => { source.setPasting(!source.pasting); source.setError('') }}>
            {t('visualizer.pasteJson')}
          </button>
          <button type="button" className="cv-btn cv-btn--quiet" onClick={source.loadSample}>{t('visualizer.loadSample')}</button>
          {loaded && (
            <button type="button" className="cv-btn cv-btn--quiet" onClick={() => setData(null)}>{t('visualizer.close')}</button>
          )}
        </div>
        {source.fileInput}
      </header>
      {source.pasting && <PasteForm source={source} />}
      {source.error && <p className="cv-banner cv-banner--error" role="alert">{source.error}</p>}
    </>
  )
}

export default DataSourceBar
