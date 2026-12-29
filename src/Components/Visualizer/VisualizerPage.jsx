"use client";

import { useCallback, useEffect, useId, useMemo, useState } from 'react'
import JsonGraph from '../Flow/JsonGraph'
import SchemaDiagram from '../Flow/SchemaDiagram'
import DataSourceBar, { VisualizerOpen, useDataSource } from './DataSourceBar'
import ExportPanel from './ExportPanel'
import { EXAMPLE_SQL } from './examples'
import { applySchemaOverrides, inferSchema } from '../../utils/schemaInference'
import { parseSqlSchema } from '../../utils/sqlParser'
import { useSessionState } from '../../utils/useSessionState'
import { Trans, useTranslation } from 'react-i18next'
import '../Converter/converter.css'
import '../field.css'
import '../field-app.css'
import './visualizer.css'

const TABS = ['graph', 'schema', 'export']

const NO_OVERRIDES = { tableNames: {}, columnTypes: {} }

const hasData = (data) => data !== null && data !== undefined

const VisualizerPage = ({ data, setData }) => {
  const { t } = useTranslation()
  const [tab, setTab] = useSessionState('visualizerTab', 'graph')
  const [source, setSource] = useSessionState('schemaSource', 'json') // json | sql
  const [sql, setSql] = useSessionState('schemaSql', '')
  const [parsed, setParsed] = useState(() => (sql.trim() ? parseSqlSchema(sql) : null))
  const [overrides, setOverrides] = useState(NO_OVERRIDES)
  const [notice, setNotice] = useState('')

  const inferred = useMemo(() => (hasData(data) ? inferSchema(data) : null), [data])
  const baseSchema = source === 'json' ? inferred : parsed?.schema ?? null

  // the edits belong to one schema: forget them when the schema is replaced
  useEffect(() => {
    setOverrides(NO_OVERRIDES)
  }, [baseSchema])

  const schema = useMemo(() => applySchemaOverrides(baseSchema, overrides), [baseSchema, overrides])

  const renameTable = useCallback((tableId, name) => {
    if (schema?.tables.some((t) => t.id !== tableId && t.name === name)) {
      setNotice(t('schema.tableExists', { name }))
      return false
    }
    setNotice('')
    setOverrides((prev) => ({ ...prev, tableNames: { ...prev.tableNames, [tableId]: name } }))
    return true
  }, [schema, t])

  const setColumnType = useCallback((tableId, column, type) => {
    setOverrides((prev) => ({ ...prev, columnTypes: { ...prev.columnTypes, [`${tableId}::${column}`]: type } }))
  }, [])

  const drawSql = (text = sql) => {
    setSql(text)
    setParsed(parseSqlSchema(text))
  }

  const hasRows = source === 'json' && !!schema?.tables.some((t) => t.rows?.length > 0)

  const loader = useDataSource(setData)
  const id = useId()
  const [dragging, setDragging] = useState(false)

  // the SQL route needs no data: everything else starts from the data
  const sqlOnly = tab === 'schema' && source === 'sql'
  const empty = !hasData(data) && !sqlOnly

  const onTabKey = (e) => {
    const step = { ArrowRight: 1, ArrowLeft: -1 }[e.key]
    if (!step) return
    e.preventDefault()
    const next = TABS[(TABS.indexOf(tab) + step + TABS.length) % TABS.length]
    setTab(next)
    document.getElementById(`${id}-${next}`)?.focus()
  }

  return (
    <main
      className={`field cv cv--field viz${dragging ? ' is-dragging' : ''}`}
      onDragOver={(e) => { e.preventDefault(); if (e.dataTransfer.types.includes('Files')) setDragging(true) }}
      onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setDragging(false) }}
      onDrop={(e) => {
        e.preventDefault()
        setDragging(false)
        loader.loadFile(e.dataTransfer.files[0])
      }}
    >
      {empty
        ? <VisualizerOpen source={loader} onSql={() => { setTab('schema'); setSource('sql') }} />
        : <>
          <DataSourceBar data={data} setData={setData} source={loader} />

          <section className="cv-panel viz-panel" aria-label={t('nav.visualizer')}>
            <header className="cv-panel__head">
              <div className="cv-views" role="tablist" aria-label={t('nav.visualizer')} onKeyDown={onTabKey}>
                {TABS.map((v) => (
                  <button key={v} id={`${id}-${v}`} type="button" role="tab" className="cv-views__tab"
                    aria-selected={tab === v} tabIndex={tab === v ? 0 : -1} onClick={() => setTab(v)}>
                    {t(`visualizer.tabs.${v}`)}
                  </button>
                ))}
              </div>
              {tab === 'schema' && (
                <div className="viz-seg" role="group" aria-label={t('visualizer.tabs.schema')}>
                  {['json', 'sql'].map((s) => (
                    <button key={s} type="button" aria-pressed={source === s} className={source === s ? 'is-on' : undefined}
                      onClick={() => setSource(s)}>
                      {t(s === 'json' ? 'schema.fromJson' : 'schema.fromSql')}
                    </button>
                  ))}
                </div>
              )}
            </header>

            <div className="viz-panel__body" role="tabpanel" aria-labelledby={`${id}-${tab}`}>
              {tab === 'graph' && (
                hasData(data)
                  ? <JsonGraph data={data} />
                  : <p className="viz-note"><Trans i18nKey="visualizer.emptyGraph" components={{ strong: <strong /> }} /></p>
              )}

              {tab === 'schema' && (
                <>
                  {(source === 'json' || notice) && (
                    <p className={`viz-hint${notice ? ' is-error' : ''}`} role={notice ? 'alert' : undefined}>
                      {notice || t('schema.fromJsonHelp')}
                    </p>
                  )}

                  {source === 'sql' && (
                    <div className="viz-sql">
                      <textarea
                        className="viz-sql__area"
                        dir="ltr"
                        spellCheck="false"
                        aria-label={t('schema.fromSql')}
                        placeholder={t('schema.sqlPlaceholder')}
                        value={sql}
                        onChange={(e) => setSql(e.target.value)}
                      />
                      <div className="viz-sql__actions">
                        <button type="button" className="field-btn" onClick={() => drawSql()}>{t('schema.drawDiagram')}</button>
                        <button type="button" className="cv-btn" onClick={() => drawSql(EXAMPLE_SQL)}>{t('schema.loadExample')}</button>
                        <label className="cv-btn viz-sql__file">
                          {t('schema.openSqlFile')}
                          <input
                            type="file"
                            accept=".sql,.txt"
                            hidden
                            onChange={(e) => {
                              const file = e.target.files[0]
                              e.target.value = ''
                              if (!file) return
                              const reader = new FileReader()
                              reader.onload = () => drawSql(reader.result)
                              reader.readAsText(file)
                            }}
                          />
                        </label>
                      </div>
                      {parsed?.errors.length > 0 && (
                        <ul className="viz-sql__errors" role="alert">
                          {parsed.errors.map((err) => (
                            <li key={`${err.code}-${JSON.stringify(err.params)}`}>{t(`schema.parseErrors.${err.code}`, err.params)}</li>
                          ))}
                        </ul>
                      )}
                    </div>
                  )}

                  {schema && schema.tables.length > 0
                    ? <SchemaDiagram schema={schema} onRenameTable={renameTable} onColumnTypeChange={setColumnType} />
                    : source === 'json' && <p className="viz-note">{t('schema.emptyJson')}</p>}
                </>
              )}

              {tab === 'export' && (
                <div className="viz-export">
                  <ExportPanel schema={schema} data={data} hasRows={hasRows} />
                </div>
              )}
            </div>
          </section>
        </>}
    </main>
  )
}

export default VisualizerPage
