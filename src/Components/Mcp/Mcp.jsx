"use client";

import React, { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { valueAt } from '../../utils/fetchPages'
import { cleanTable } from '../../utils/structure'
import { buildArguments, detectToolPaging, resultData, rowSources } from '../../utils/mcp/extract'
import { PAGE_DELAY, fieldsOf, runSource } from '../../utils/mcp/runSource'
import { lostColumns, missingSources, typed } from '../../utils/mcp/replay'
import { SharedBanner, useSharedStructure } from '../Converter/SharedStructure'
import Catalog from './Catalog'
import Chat from './Chat'
import Connection from './Connection'
import Destination from './Destination'
import Found from './Found'
import Join from './Join'
import Recipes from './Recipes'
import SaveRecipe from './SaveRecipe'
import { Arguments, SourceList } from './Source'
import { useMcpServer } from './useMcpServer'
import { useRecipes } from './useRecipes'
import { useReplay } from './useReplay'
import Write from './Write'
import '../Converter/converter.css'
import '../field.css'
import '../field-app.css'
import '../ApiTester/api-tester.css'
import '../ApiToExcel/api-to-excel.css'
import '../DbLoad/dbload.css'
import './mcp.css'
import './recipes.css'

const VALIDATORS = { cleanTable }
const DESTINATION = { kind: 'file', format: 'xlsx', file: null, db: null, fileMode: 'append', dbMode: 'insert', target: 'postgres', createTables: true }

const fileNameOf = (name) => name.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^\w-]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 60) || 'data'

let runs = 0

const Mcp = () => {
  const { t } = useTranslation()
  const shared = useSharedStructure('table', VALIDATORS)
  const mcp = useMcpServer({ storageKey: 'mcp', onDrop: () => { setSource(null); setRun(null); setResult(null); setJoined(null); setPreset(null); recipe.dropped() } })
  const { server, busy, failure, start, finish, isCurrent, fail } = mcp
  const [source, setSource] = useState(null)
  const [values, setValues] = useState({})
  const [errors, setErrors] = useState({})
  const [run, setRun] = useState(null) // the first run: { id, source, sources, json, args, fields, paging, first }
  const [result, setResult] = useState(null) // all the pages, as fetchAll gives them
  const [destination, setDestination] = useState(DESTINATION)
  const [joined, setJoined] = useState(null) // the rows with those of another source (Join.jsx)
  const [joins, setJoins] = useState(0) // a join changes the columns: what was changed in the structure before it is dropped
  const [pages, setPages] = useState(null) // how the pages of result were read: { paging, maxPages }
  const [preset, setPreset] = useState(null) // the structure of a recipe, for Write.jsx: a new object is applied again
  const [table, setTable] = useState(null) // the structure on screen
  const recipes = useRecipes()
  const recipe = useReplay({
    mcp,
    show: {
      source: ({ source: next, values: saved, errors: wrong }) => { open(next); setValues(saved); setErrors(wrong) },
      data: ({ run: next, result: read, destination: to, table: columns }) => {
        setRun({ ...next, id: ++runs })
        setResult(read)
        if (!columns) return
        setPages({ paging: next.paging, maxPages: recipe.replay.recipe.maxPages })
        if (to) setDestination((d) => ({ ...d, restore: undefined, ...to }))
        setPreset({ ...columns })
      },
      target: (patch) => { setDestination((d) => ({ ...d, ...patch })); setPreset((p) => p && { ...p }) },
    },
  })
  const { replay } = recipe

  const open = (next) => {
    setSource(next)
    setRun(null)
    setResult(null)
    setJoined(null)
    setPreset(null)
    setErrors({})
    setValues(Object.fromEntries(fieldsOf(next).map((f) => [f.name, f.initial])))
  }
  const choose = (next) => {
    mcp.clear()
    recipe.cancel()
    open(next)
  }
  const fields = useMemo(() => fieldsOf(source), [source])

  /** The data of a result as the page keeps it, or null when there is none. */
  const toRun = (from, given, args) => {
    const { json, text } = resultData(given)
    const sources = json === undefined ? [] : rowSources(json)
    if (sources.length === 0) return { run: null, text }
    const its = fieldsOf(from)
    return { run: { id: ++runs, sources, source: sources[0], json, args, fields: its, first: given, paging: detectToolPaging({ json, fields: its, args, list: sources[0] }) }, text }
  }

  const runOnce = async () => {
    const { args, errors: wrong } = buildArguments(fields, values)
    setErrors(wrong)
    const [first] = Object.keys(wrong)
    if (first) { document.querySelector(`.mc-args [data-field="${CSS.escape(first)}"]`)?.focus(); return }
    const controller = start('run')
    recipe.cancel()
    setPreset(null)
    setRun(null)
    setResult(null)
    setJoined(null)
    try {
      const given = await mcp.call(source, args, controller.signal)
      if (controller.signal.aborted) return
      const { run: made, text } = toRun(source, given, args)
      if (made) setRun(made)
      else fail({ error: { code: 'noData', text }, step: 'run' })
    } catch (e) {
      if (!controller.signal.aborted) fail({ error: e, step: 'run' })
    } finally {
      finish(controller)
    }
  }

  // what a tool gave in the chat takes the place of what is on the page. auto: nobody asked for it, so a mere
  // "done" or the details of one item must not take the place of a list
  const showChatResult = (from, args, given, { auto = false } = {}) => {
    const { run: made } = toRun(from, given, args)
    if (!made) return { rows: 0, morePages: false }
    const { type, guess } = made.paging
    const told = { rows: made.source.count, morePages: type === 'none' ? false : guess ? 'maybe' : true }
    if (auto && made.source.single && run && !run.source.single) return told
    recipe.cancel()
    open(from)
    setValues((all) => ({ ...all, ...Object.fromEntries(made.fields.filter((f) => args[f.name] !== undefined && args[f.name] !== null).map((f) => [f.name, typed(f, args[f.name]) ?? ''])) }))
    setRun(made)
    return told
  }
  const chooseFormat = (format) => setDestination((d) => ({
    ...d, kind: 'file', format, online: null, restore: null, file: d.file && (d.file.format ?? d.file.info?.format) === format ? d.file : null,
  }))

  const pickList = (list) => {
    recipe.cancel()
    setPreset(null)
    setResult(null)
    setJoined(null)
    setRun((r) => ({ ...r, id: ++runs, source: list, paging: detectToolPaging({ json: r.json, fields, args: r.args, list }) }))
  }

  const readAll = async (paging, maxPages) => {
    const controller = start('pages')
    const done = await runSource({
      call: mcp.call, source, args: run.args, paging, list: run.source, maxPages, delayMs: PAGE_DELAY[server.via], signal: controller.signal,
      onProgress: (p) => { if (isCurrent(controller)) mcp.setProgress(p) },
      first: run.first,
    })
    if (!isCurrent(controller)) return
    finish(controller)
    if (done.error) fail({ error: done.error, step: 'pages' })
    if (done.items.length) { if (joined) join(null); setResult(done); setPages({ paging, maxPages }) }
  }

  const extracted = useMemo(() => {
    if (!run) return null
    if (result) return result.items
    return run.source.single ? [run.json] : valueAt(run.json, run.source.path)
  }, [run, result])
  const items = joined ?? extracted
  const join = (rows) => {
    setJoined(rows)
    setJoins((n) => n + 1)
    // without the join, the rows are again those of the recipe
    if (!rows) setPreset((p) => p && { ...p })
  }
  const place = (patch) => {
    if (!patch) return
    setDestination((d) => ({ ...d, ...patch }))
    // other columns are on screen: the recipe fills them too
    if (patch.file || patch.db || patch.online || patch.kind) setPreset((p) => p && { ...p })
  }

  const change = (patch) => {
    const made = recipe.chosen(patch)
    if (made instanceof Promise) made.then(place)
    else place(made)
  }

  const ready = replay?.step === 'ready' && replay.recipe && table && items?.length > 0
  const missing = useMemo(() => (ready ? missingSources(table, items) : []), [ready, table, items])
  const lost = useMemo(() => (ready ? lostColumns(replay.recipe.table, table) : null), [ready, table, replay])
  // the keys of a database are its own
  const lostKeys = destination.kind === 'file' ? lost?.keys : null

  return (
    <main className="field cv cv--field at ax mc">
      <h1 className="field-title ax-title">{t('mcp.title')}</h1>
      <p className="field-text">{t('mcp.text')}</p>
      {!items?.length && <SharedBanner shared={shared} readyText={t('mcp.sharedReady', { name: shared.name })} />}

      <Recipes recipes={recipes} replay={replay} mcp={mcp} rows={extracted?.length ?? 0} missing={missing} gone={lost?.gone} keys={lostKeys}
        onUpdate={recipe.start} onAgree={() => recipe.go(true)} onCancel={() => { mcp.stop(); recipe.cancel() }} onOpenFile={recipe.openFile} />

      <Connection mcp={{ ...mcp, stop: () => { recipe.stop(); mcp.stop() } }} failureNote={failure?.step === 'pages' && result && <p>{t('mcp.found.kept')}</p>}>
        {!server && <Catalog disabled={Boolean(busy)} onPick={(url, { via } = {}) => mcp.connect(via === 'server' && mcp.signedIn ? 'server' : mcp.via, { address: url })} />}
      </Connection>

      {!server && !busy && !failure && (
        <section className="field-card ax-empty">
          <h2 className="ax-empty__title">{t('mcp.empty.title')}</h2>
          <ul className="mc-how">
            {['server', 'data', 'place', 'structure'].map((step) => <li key={step}>{t(`mcp.empty.${step}`)}</li>)}
          </ul>
        </section>
      )}

      {server && (
        <div className="cv-panel mc-steps">
          <Chat key={server.url} mcp={mcp} onResult={showChatResult} onFormat={chooseFormat} />
          <section className="db-step" aria-labelledby="mc-step-2">
            <h2 className="db-step__title" id="mc-step-2"><span className="db-step__n">1</span>{t('mcp.steps.source')}</h2>
            <p className="db-step__text">{t('mcp.connected', { name: server.name })}</p>
            {server.sources.length === 0
              ? <p className="cv-banner">{t('mcp.source.empty')}</p>
              : <div className="mc-choose">
                <div><SourceList sources={server.sources} selected={source} onSelect={choose} disabled={Boolean(busy)} /></div>
                {source
                  ? <div className="mc-detail">
                    <h3 className="mc-detail__title"><bdi>{source.title}</bdi></h3>
                    {source.description && <p className="mc-detail__text"><bdi>{source.description}</bdi></p>}
                    <Arguments key={source.id} source={source} fields={fields} values={values} errors={errors} busy={Boolean(busy)}
                      onChange={(name, v) => { setValues((all) => ({ ...all, [name]: v })); setErrors({}) }} onRun={runOnce} />
                    {run && <Found key={run.id} run={run} count={extracted.length} result={result} busy={Boolean(busy)} onSource={pickList} onReadAll={readAll} />}
                  </div>
                  : <p className="ax-note mc-detail">{t('mcp.source.choose')}</p>}
              </div>}
          </section>

          {items?.length > 0 && (
            <>
              <Join key={`join-${run.id}-${result ? 'all' : 'first'}`} items={extracted} name={source.title} mcp={mcp} disabled={Boolean(busy)} onItems={join} />
              <section className="db-step" aria-labelledby="mc-step-3">
                <h2 className="db-step__title" id="mc-step-3"><span className="db-step__n">2</span>{t('mcp.steps.destination')}</h2>
                <Destination value={destination} onChange={change} baseName={fileNameOf(source.title)} disabled={Boolean(busy)} />
              </section>
              <Write items={items} runId={`${run.id}.${joins}`} baseName={fileNameOf(source.title)} value={destination} shared={shared} disabled={Boolean(busy)} preset={preset} onTable={setTable}
                partial={['maxPages', 'maxItems'].includes(result?.stopped)} />
              <SaveRecipe recipes={recipes} replay={replay} server={server} source={source} run={run} pages={result && pages} joined={Boolean(joined)}
                table={table} destination={destination} disabled={Boolean(busy)} />
            </>
          )}
        </div>
      )}
    </main>
  )
}

export default Mcp
