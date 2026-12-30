"use client";

import React, { useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { PAGE_DELAY } from '../../utils/mcp/runSource'
import { MAX_ROWS, countRepeated, mappingErrors, planRows, rowFields, sendRows, suggestMapping, usesColumns } from '../../utils/mcp/rowCalls'
import Connection, { hostOf } from '../Mcp/Connection'
import { SourceList } from '../Mcp/Source'
import { useMcpServer } from '../Mcp/useMcpServer'
import { sourceTable } from '../TableSource/TableSource'
import FileStep from './FileStep'
import Matching from './Matching'
import Report from './Report'
import Send from './Send'
import { useLeaveWarning } from './useLeaveWarning'
import '../Converter/converter.css'
import '../field.css'
import '../field-app.css'
import '../ApiTester/api-tester.css'
import '../ApiToExcel/api-to-excel.css'
import '../DbLoad/dbload.css'
import '../Mcp/mcp.css'
import './excel-to-mcp.css'

const isSent = ({ status }) => status !== 'refused'

let files = 0

const ExcelToMcp = () => {
  const { t } = useTranslation()
  const mcp = useMcpServer({ storageKey: 'excelToMcp', onDrop: () => setAgreed(null) })
  const { server, failure } = mcp
  const [chosen, setChosen] = useState(null) // the tool, kept when the connection is lost: { url, source }
  const [file, setFile] = useState(null) // { id, value }
  const [custom, setCustom] = useState(null) // { key, mapping }: what the user changed
  const sent = useRef(new Map()) // row index -> what became of it; never replaced while rows are being sent
  const [version, setVersion] = useState(0) // changes with it
  const [tried, setTried] = useState(null) // { gate, index }
  const [agreed, setAgreed] = useState(null) // { gate, count }: how many calls the user agreed to
  const [running, setRunning] = useState(null) // 'try' | 'send'
  const [stopping, setStopping] = useState(false)
  const [stopped, setStopped] = useState(null)
  const [saved, setSaved] = useState(true) // the report of what was sent
  const lock = useRef(false) // two clicks before the page is drawn again

  const touch = () => setVersion((v) => v + 1)
  // rows of this file were received by this tool: changing either would forget which ones
  const locked = useMemo(() => [...sent.current.values()].some(isSent), [version]) // eslint-disable-line react-hooks/exhaustive-deps
  const busy = Boolean(mcp.busy) || Boolean(running)
  useLeaveWarning(Boolean(running) || !saved, t('excelToMcp.leave'))

  const found = server && chosen?.url === server.url ? server.sources.find(({ id }) => id === chosen.source.id) : null
  const source = found ?? (locked || running || !server ? chosen?.source : null)
  const url = chosen?.url ?? server?.url
  const host = hostOf(url ?? '')
  const tools = useMemo(() => server?.sources.filter(({ kind }) => kind === 'tool') ?? [], [server])

  const table = useMemo(() => sourceTable(file?.value), [file])
  const fields = useMemo(() => (source ? rowFields(source.tool) : []), [source])
  const tooMany = table && table.rowCount > MAX_ROWS
  const usable = source && table?.rowCount > 0 && !tooMany

  const key = `${file?.id}|${file?.value.active}|${table?.headerRow}|${url}|${source?.id}|${JSON.stringify(fields)}`
  const proposed = useMemo(() => (usable ? suggestMapping(fields, table) : {}), [usable, fields, table])
  const mapping = custom?.key === key ? custom.mapping : proposed
  const errors = useMemo(() => mappingErrors(fields, mapping), [fields, mapping])
  const plan = useMemo(() => (usable ? planRows(fields, mapping, table.rows) : []), [usable, fields, mapping, table])
  const repeated = useMemo(() => countRepeated(plan), [plan])
  const left = plan.filter(({ problems }) => problems).length
  const noColumn = fields.length > 0 && !usesColumns(mapping)
  const blocked = Object.keys(errors).length > 0 || noColumn || fields.length === 0
  // a try only says something about the matching it was made with
  const gate = `${key}|${JSON.stringify(mapping)}`
  const trial = tried?.gate === gate && sent.current.has(tried.index) ? { index: tried.index, outcome: sent.current.get(tried.index) } : null

  const forget = () => {
    sent.current = new Map()
    setTried(null)
    setAgreed(null)
    setStopped(null)
    setSaved(true)
    touch()
  }
  const chooseTool = (next) => {
    if (lock.current) return
    mcp.clear()
    if (next.id !== chosen?.source.id || server.url !== chosen.url) forget()
    setChosen({ url: server.url, source: next })
  }
  const chooseFile = (value, isNew) => {
    if (lock.current || locked) return
    forget()
    setFile((f) => ({ id: isNew ? ++files : f.id, value }))
  }
  const startOver = () => {
    if (!window.confirm(t('excelToMcp.startOver.confirm'))) return
    forget()
    setChosen(null)
    setFile(null)
  }

  const send = async (what, rows) => {
    if (lock.current || !found) return
    lock.current = true
    const controller = mcp.start(what)
    const onStop = () => setStopping(true)
    controller.signal.addEventListener('abort', onStop)
    setRunning(what)
    setStopped(null)
    setSaved(false)
    const map = sent.current
    try {
      const done = await sendRows({
        plan: rows, sent: map, delayMs: PAGE_DELAY[server.via], signal: controller.signal, onChange: touch,
        call: (args, signal) => mcp.call(found, args, signal),
        onWait: (waiting) => { if (mcp.isCurrent(controller)) mcp.setProgress(waiting ? { waiting } : null) },
      })
      if (what === 'send' || done.stopped === 'slowDown') setStopped(done.stopped === 'end' || done.stopped === 'error' ? null : done)
      if (done.stopped === 'error' && mcp.isCurrent(controller)) mcp.fail({ error: done.error, step: what })
      if (![...map.values()].some(isSent)) setSaved(true)
    } finally {
      controller.signal.removeEventListener('abort', onStop)
      lock.current = false
      setRunning(null)
      setStopping(false)
      mcp.finish(controller)
    }
  }
  const tryRow = (row) => { setTried({ gate, index: row.index }); send('try', [row]) }

  const resolve = (index, wasDone) => {
    const outcome = sent.current.get(index)
    if (lock.current || outcome?.status !== 'uncertain') return
    if (wasDone) sent.current.set(index, { status: 'done', byUser: true, text: '', ids: {} })
    else sent.current.delete(index)
    setAgreed(null)
    touch()
  }
  const retryRefused = () => {
    if (lock.current) return
    for (const [index, { status }] of [...sent.current]) if (status === 'refused') sent.current.delete(index)
    setAgreed(null)
    touch()
  }

  const showTools = server && !locked && !running
  const steps = server || source
  return (
    <main className="field cv cv--field at ax mc em">
      <h1 className="field-title ax-title">{t('excelToMcp.title')}</h1>
      <p className="field-text">{t('excelToMcp.text')}</p>

      <Connection mcp={mcp} busyText={running && t(running === 'try' ? 'excelToMcp.try.sending' : 'excelToMcp.send.sending', { host })} />

      {!steps && !busy && !failure && (
        <section className="field-card ax-empty">
          <h2 className="ax-empty__title">{t('mcp.empty.title')}</h2>
          <ul className="mc-how">
            {['server', 'file', 'match', 'try'].map((step) => <li key={step}>{t(`excelToMcp.empty.${step}`)}</li>)}
          </ul>
        </section>
      )}

      {steps && (
        <div className="cv-panel mc-steps">
          <section className="db-step" aria-labelledby="em-step-1">
            <div className="db-step__bar">
              <h2 className="db-step__title" id="em-step-1"><span className="db-step__n">1</span>{t('excelToMcp.steps.tool')}</h2>
              {locked && <button type="button" className="cv-btn cv-btn--small" disabled={busy} onClick={startOver}>{t('excelToMcp.startOver.label')}</button>}
            </div>
            {server && <p className="db-step__text">{t('mcp.connected', { name: server.name })}</p>}
            {showTools && tools.length === 0 && <p className="cv-banner">{t('excelToMcp.noTools')}</p>}
            {showTools && tools.length > 0
              ? <div className="mc-choose">
                <div><SourceList sources={tools} selected={source} onSelect={chooseTool} disabled={busy} /></div>
                {source
                  ? <div className="mc-detail">
                    <h3 className="mc-detail__title"><bdi>{source.title}</bdi></h3>
                    {source.description && <p className="mc-detail__text"><bdi>{source.description}</bdi></p>}
                    {source.tool.annotations?.destructiveHint === true && <p className="ax-note ax-note--warn">{t('excelToMcp.destructive')}</p>}
                  </div>
                  : <p className="ax-note mc-detail">{t('excelToMcp.chooseTool')}</p>}
              </div>
              : source && (
                <div className="mc-detail">
                  <h3 className="mc-detail__title"><bdi>{source.title}</bdi> (<bdi>{host}</bdi>)</h3>
                  {locked && <p className="ax-note">{t('excelToMcp.locked')}</p>}
                </div>
              )}
          </section>

          <section className="db-step" aria-labelledby="em-step-2">
            <h2 className="db-step__title" id="em-step-2"><span className="db-step__n">2</span>{t('excelToMcp.steps.file')}</h2>
            <p className="db-step__text">{t('excelToMcp.file.text', { max: MAX_ROWS.toLocaleString() })}</p>
            <FileStep value={file?.value} locked={locked || busy} onChange={chooseFile} />
            {tooMany && <p className="cv-banner cv-banner--error" role="alert">{t('excelToMcp.file.tooMany', { count: table.rowCount, max: MAX_ROWS.toLocaleString() })}</p>}
            {table?.rowCount === 0 && <p className="cv-banner">{t('excelToMcp.file.noRows')}</p>}
          </section>

          {usable && (
            <>
              <section className="db-step" aria-labelledby="em-step-3">
                <div className="db-step__bar">
                  <h2 className="db-step__title" id="em-step-3"><span className="db-step__n">3</span>{t('excelToMcp.steps.match')}</h2>
                  {custom?.key === key && <button type="button" className="cv-btn cv-btn--small cv-btn--quiet" disabled={busy} onClick={() => setCustom(null)}>{t('mcp.structure.reset')}</button>}
                </div>
                <p className="db-step__text">{t('excelToMcp.match.text')}</p>
                <Matching key={key} fields={fields} mapping={mapping} errors={errors} table={table} disabled={busy} onChange={(next) => setCustom({ key, mapping: next })} />
              </section>

              <section className="db-step em-check" aria-labelledby="em-step-4">
                <h2 className="db-step__title" id="em-step-4"><span className="db-step__n">4</span>{t('excelToMcp.steps.send')}</h2>
                {blocked
                  ? fields.length > 0 && <p className="ax-note ax-note--warn" role="status">{t(noColumn && !Object.keys(errors).length ? 'excelToMcp.match.noColumn' : 'excelToMcp.match.unfinished', { names: Object.keys(errors).join(', ') })}</p>
                  : <>
                    <p className="ax-note" role="status">
                      {t('excelToMcp.check.ready', { count: plan.length - left })}
                      {left > 0 && <> <strong>{t('excelToMcp.check.left', { count: left })}</strong></>}
                      {repeated > 0 && <> {t('excelToMcp.check.repeated', { count: repeated })}</>}
                    </p>
                    <Send source={source} host={host} live={Boolean(found)} fromBrowser={server?.via === 'browser'} plan={plan} sent={sent.current} tried={trial} agreed={agreed?.gate === gate ? agreed.count : 0} blocked={blocked}
                      running={Boolean(running)} stopping={stopping} stopped={stopped} progress={running === 'send'}
                      onAgree={(count) => setAgreed({ gate, count })} onTry={tryRow} onSend={() => send('send', plan)} onStop={() => mcp.stop()} />
                  </>}
              </section>

              {(sent.current.size > 0 || (left > 0 && !blocked)) && (
                <Report table={table} plan={plan} sent={sent.current} version={version} fileName={file.value.fileName} busy={busy}
                  onResolve={resolve} onRetryRefused={retryRefused} onDownloaded={() => setSaved(true)} />
              )}
            </>
          )}
        </div>
      )}
    </main>
  )
}

export default ExcelToMcp
