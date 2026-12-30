"use client";

import React, { useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { valueAt } from '../../utils/fetchPages'
import { buildArguments, detectToolPaging, resultData, rowSources } from '../../utils/mcp/extract'
import { PAGE_DELAY, fieldsOf, runSource } from '../../utils/mcp/runSource'
import { hostOf } from './Connection'
import Failure from './Failure'
import Found from './Found'
import { Arguments, SourceList } from './Source'

const rowsOf = (json, { single, path }) => (single ? [json] : valueAt(json, path))

let runs = 0

/**
 * Reads the rows of a tool or document of a connected server, for a join. onRead({ id, name, items } | null)
 * apart: the connection is drawn elsewhere on the page, so what goes on and what fails is told here
 */
const JoinReader = ({ mcp, apart, onRead }) => {
  const { t } = useTranslation()
  const box = useRef(null)
  const { server, busy, progress } = mcp
  const [source, setSource] = useState(null)
  const [values, setValues] = useState({})
  const [errors, setErrors] = useState({})
  const [run, setRun] = useState(null) // as in Mcp.jsx: { id, source: the list kept, sources, json, args, fields, first, paging }
  const [result, setResult] = useState(null)
  const [failure, setFailure] = useState(null)
  const [mine, setMine] = useState(false) // what the connection is doing was asked here
  const fields = useMemo(() => fieldsOf(source), [source])
  const current = useRef(null) // the controller of what was asked here

  // closed while it reads: the connection goes on without it
  useEffect(() => () => current.current?.abort(), [])

  const tell = (next, items) => onRead(next && { id: next.id, name: source.title, items })
  const forget = () => { setFailure(null); setRun(null); setResult(null); onRead(null) }
  const fail = (error, step) => {
    // signing in is done where the connection is
    if (!apart || error.code === 'auth') mcp.fail({ error, step })
    if (apart) setFailure(error)
  }
  const choose = (next) => {
    if (!apart) mcp.clear()
    forget()
    setSource(next)
    setErrors({})
    setValues(Object.fromEntries(fieldsOf(next).map((f) => [f.name, f.initial])))
  }

  const runOnce = async () => {
    const { args, errors: wrong } = buildArguments(fields, values)
    setErrors(wrong)
    const [first] = Object.keys(wrong)
    if (first) { box.current.querySelector(`.mc-args [data-field="${CSS.escape(first)}"]`)?.focus(); return }
    const controller = current.current = mcp.start('run')
    setMine(true)
    forget()
    try {
      const given = await mcp.call(source, args, controller.signal)
      if (controller.signal.aborted) return
      const { json, text } = resultData(given)
      const sources = json === undefined ? [] : rowSources(json)
      if (sources.length === 0) { fail({ code: 'noData', text }, 'run'); return }
      const [list] = sources
      const next = { id: ++runs, sources, source: list, json, args, fields, first: given, paging: detectToolPaging({ json, fields, args, list }) }
      setRun(next)
      tell(next, rowsOf(json, list))
    } catch (e) {
      if (!controller.signal.aborted) fail(e, 'run')
    } finally {
      mcp.finish(controller)
      setMine(false)
    }
  }

  const pickList = (list) => {
    const next = { ...run, id: ++runs, source: list, paging: detectToolPaging({ json: run.json, fields, args: run.args, list }) }
    setResult(null)
    setRun(next)
    tell(next, rowsOf(run.json, list))
  }

  const readAll = async (paging, maxPages) => {
    const controller = current.current = mcp.start('pages')
    setMine(true)
    setFailure(null)
    const done = await runSource({
      call: mcp.call, source, args: run.args, paging, list: run.source, maxPages, delayMs: PAGE_DELAY[server.via], signal: controller.signal,
      onProgress: (p) => { if (mcp.isCurrent(controller)) mcp.setProgress(p) },
      first: run.first,
    })
    if (!mcp.isCurrent(controller)) return
    mcp.finish(controller)
    if (!box.current) return
    setMine(false)
    if (done.error) fail(done.error, 'pages')
    if (done.items.length) { setResult(done); tell(run, done.items) }
  }

  const host = hostOf(server.url)
  const disabled = Boolean(busy)
  return (
    <div className="jn-reader" ref={box}>
      {server.sources.length === 0
        ? <p className="cv-banner">{t('mcp.source.empty')}</p>
        : <div className="mc-choose">
          <div><SourceList sources={server.sources} selected={source} onSelect={choose} disabled={disabled} /></div>
          {source
            ? <div className="mc-detail">
              <h4 className="mc-detail__title"><bdi>{source.title}</bdi></h4>
              {source.description && <p className="mc-detail__text"><bdi>{source.description}</bdi></p>}
              <Arguments key={source.id} source={source} fields={fields} values={values} errors={errors} busy={disabled}
                onChange={(name, v) => { setValues((all) => ({ ...all, [name]: v })); setErrors({}) }} onRun={runOnce} />
              {apart && (
                <div role="status" className="mc-actions">
                  {mine && busy && (
                    <>
                      <span>{busy === 'pages' && progress ? t('converter.file.rows', { count: progress.items }) : t(`mcp.busy.${busy}`, { host })}</span>
                      <button type="button" className="cv-btn cv-btn--small" onClick={() => mcp.stop()}>{t('apiToExcel.stop')}</button>
                    </>
                  )}
                </div>
              )}
              {failure && (failure.code === 'auth'
                ? <p className="cv-banner cv-banner--error" role="alert">{t('mcp.join.signInAgain', { host })}</p>
                : <Failure error={failure} host={host}>{result && <p>{t('mcp.found.kept')}</p>}</Failure>)}
              {run && <Found key={run.id} run={run} count={(result?.items ?? rowsOf(run.json, run.source)).length} result={result} busy={disabled} onSource={pickList} onReadAll={readAll} />}
              {run && !result && run.paging.type !== 'none' && <p className="ax-note ax-note--warn">{t('mcp.join.firstPage')}</p>}
            </div>
            : <p className="ax-note mc-detail">{t('mcp.source.choose')}</p>}
        </div>}
    </div>
  )
}

export default JoinReader
