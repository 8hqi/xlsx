"use client";

import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import KeysPanel from '../Converter/KeysPanel'
import MappingsMenu from '../Converter/MappingsMenu'
import { SharedBanner, useSharedStructure } from '../Converter/SharedStructure'
import Actions from '../Converter/Actions'
import JsonGraph from '../Flow/JsonGraph'
import { Tables } from '../Converter/Preview'
import { highlightJson } from '../JsonCode'
import { UndoIcon } from '../Converter/icons'
import Mascot from '../Mascot'
import FormScene from '../scene3d/FormScene'
import { OBJECT_FRAME, OBJECT_SLOTS, objectScene } from '../scene3d/objectScene'
import {
  groupNodes,
  includedCount,
  concatNodes,
  moveNode,
  moveOut,
  splitConcat,
  updateConcat,
  renameNode,
  setIncluded,
  ungroupNode,
  setFieldType,
  typeIssues,
} from '../../utils/converter'
import { wrapOutput } from '../../utils/output'
import { applyJsonMapping, getPath, inferShape, normalizeInput, originOf, presence, reshape } from '../../utils/reshape'
import { parseJsonBody } from '../../utils/http'
import { useSessionState } from '../../utils/useSessionState'
import '../Converter/converter.css'
import '../field.css'
import '../field-app.css'
import './reshape.css'

const PREVIEW_ITEMS = 20
const GRAPH_ITEMS = 200

const SAMPLE = [
  { id: 'ord-1001', placed: '2024-03-02', customer: { name: 'Amina Benali', email: 'amina@atlas.ma', address: { city: 'Casablanca', zip: '20250' } }, total: 129.9, paid: true },
  { id: 'ord-1002', placed: '2024-03-04', customer: { name: 'Lucas Martin', email: 'lucas@lyon.fr', address: { city: 'Lyon', zip: '69002' } }, total: 54, paid: false, note: 'Leave at the door' },
  { id: 'ord-1003', placed: '2024-03-05', customer: { name: 'Sara El Idrissi', email: 'sara@rabat.ma', address: { city: 'Rabat', zip: '10000' } }, total: 310.5, paid: true },
]

const dotted = (path) => path.join('.')

/** Saved structure on the items: the new keys, and the report of what did not match. */
const applyStructure = (data, items, inferred) => {
  const { nodes, added } = applyJsonMapping(data, inferred)
  const counts = presence(items, nodes)
  const missing = []
  const visit = (list, prefix) => list.forEach((n) => {
    if (n.kind === 'group') visit(n.children, [...prefix, n.key])
    else if (n.kind === 'field' && counts.get(n.id) === 0) missing.push(dotted([...prefix, n.key]))
  })
  visit(nodes, [])
  return { nodes, added, missing }
}

// ------------------------------------------------------------------ empty state

const OpenJson = ({ onText, onSample, error, setError }) => {
  const { t } = useTranslation()
  const id = useId()
  const input = useRef(null)
  const [pasting, setPasting] = useState(false)
  const [text, setText] = useState('')

  const usePasted = (e) => {
    e.preventDefault()
    onText(text, t('reshape.pasted'))
  }

  // the scene shows the sample, then the pasted JSON once it reads; it keeps the last one that did
  const parsed = useMemo(() => (pasting && text.trim() ? parseJsonBody(text) : null), [pasting, text])
  const valid = parsed?.ok && parsed.value !== undefined
  const lastValid = useRef(SAMPLE)
  if (valid) lastValid.current = parsed.value
  if (!pasting) lastValid.current = SAMPLE
  const first = Array.isArray(lastValid.current) ? lastValid.current[0] : lastValid.current
  const scene = objectScene(first, t)
  const status = error ? 'error' : valid ? 'success' : 'idle'

  return (
    <section className="field-open">
      <div className="field-open__intro">
        <h1 className="field-title">{t('reshape.empty.title')}</h1>
        <p className="field-text">{t('reshape.empty.text')}</p>

        {!pasting
          ? <div className="field-actions field-open__actions">
            <button type="button" className="field-btn" onClick={() => input.current?.click()}>{t('reshape.empty.choose')}</button>
            <button type="button" className="field-btn field-btn--light" onClick={() => { setPasting(true); setError('') }}>{t('reshape.empty.paste')}</button>
            <button type="button" className="field-open__sample" onClick={onSample}>{t('converter.empty.sample')}</button>
          </div>
          : <form className="field-card rs-paste" onSubmit={usePasted}>
            <label htmlFor={`${id}-json`} className="rs-paste__label">{t('reshape.empty.paste')}</label>
            <textarea
              id={`${id}-json`}
              className="rs-paste__area"
              value={text}
              dir="ltr"
              spellCheck="false"
              autoFocus
              placeholder={'[\n  { "id": 1, "name": "Amina" }\n]'}
              aria-invalid={error ? true : undefined}
              aria-describedby={error ? `${id}-error` : undefined}
              onChange={(e) => { setText(e.target.value); setError('') }}
            />
            <div className="rs-paste__actions">
              <button type="button" className="field-btn field-btn--light" onClick={() => { setPasting(false); setError('') }}>{t('apiTester.cancel')}</button>
              <button type="submit" className="field-btn" disabled={!text.trim()}>{t('reshape.empty.usePasted')}</button>
            </div>
          </form>}

        {error && <p className="field-open__error" id={`${id}-error`} role="alert">{error}</p>}
      </div>

      <div className="field-open__scene">
        <Mascot pose={error ? 'error' : 'main'} motion="none" className="field-open__mascot" />
        <FormScene names={OBJECT_SLOTS} labels={scene.labels} fields={scene.fields} focus={null} status={status} frame={OBJECT_FRAME} />
      </div>

      <input ref={input} type="file" hidden accept=".json,application/json"
        onChange={(e) => {
          const file = e.target.files?.[0]
          e.target.value = ''
          if (file) file.text().then((txt) => onText(txt, file.name))
        }} />
    </section>
  )
}

// ------------------------------------------------------------------ preview

const Code = ({ value, total }) => {
  const { t } = useTranslation()
  const text = useMemo(() => JSON.stringify(value, null, 2), [value])
  return (
    <>
      {total > PREVIEW_ITEMS && <p className="cv-note">{t('converter.preview.firstItems', { shown: PREVIEW_ITEMS, total: total.toLocaleString() })}</p>}
      <pre className="cv-code rs-code" dir="ltr" tabIndex={0}><code>{highlightJson(text)}</code></pre>
    </>
  )
}

const VIEWS = ['result', 'original', 'graph', 'tables']

const Preview = ({ result, original, single, missing, setMissing, view, setView, output, setOutput, rootName }) => {
  const { t } = useTranslation()
  const id = useId()
  const sample = (list, wrap = false) => (single ? list[0] : wrap ? wrapOutput(list.slice(0, PREVIEW_ITEMS), output) : list.slice(0, PREVIEW_ITEMS))
  const graphData = useMemo(() => (single ? result[0] : result.slice(0, GRAPH_ITEMS)), [result, single])

  const onKey = (e) => {
    const step = { ArrowRight: 1, ArrowLeft: -1 }[e.key]
    if (!step) return
    e.preventDefault()
    const next = VIEWS[(VIEWS.indexOf(view) + step + VIEWS.length) % VIEWS.length]
    setView(next)
    document.getElementById(`${id}-${next}`)?.focus()
  }

  return (
    <section className="cv-panel cv-preview rs-preview" aria-label={t('converter.preview.title')}>
      <header className="cv-panel__head cv-preview__head">
        <div className="cv-views" role="tablist" aria-label={t('converter.preview.title')} onKeyDown={onKey}>
          {VIEWS.map((v) => (
            <button key={v} id={`${id}-${v}`} type="button" role="tab" className="cv-views__tab"
              aria-selected={view === v} tabIndex={view === v ? 0 : -1} onClick={() => setView(v)}>
              {t(`reshape.views.${v}`)}
            </button>
          ))}
        </div>
        <label className="cv-select-label">
          <span>{t('reshape.missing.label')}</span>
          <select className="cv-select" value={missing} onChange={(e) => setMissing(e.target.value)}>
            <option value="omit">{t('reshape.missing.omit')}</option>
            <option value="null">{t('reshape.missing.null')}</option>
          </select>
        </label>
        {setOutput && (
          <label className="cv-select-label cv-root">
            <span>{t('converter.preview.root')}</span>
            <select className="cv-select" value={output.root} onChange={(e) => setOutput({ ...output, root: e.target.value })}>
              <option value="array">{t('converter.preview.rootArray')}</option>
              <option value="object">{t('converter.preview.rootObject')}</option>
            </select>
            {output.root === 'object' && (
              <input className="cv-input cv-input--key cv-root__key" value={output.rootKey ?? ''} dir="ltr" spellCheck="false"
                aria-label={t('converter.preview.rootKey')} placeholder="data"
                onChange={(e) => setOutput({ ...output, rootKey: e.target.value })} />
            )}
          </label>
        )}
      </header>
      <div className="cv-preview__body" role="tabpanel" aria-labelledby={`${id}-${view}`}>
        {view === 'result' && <Code value={sample(result, true)} total={single ? 1 : result.length} />}
        {view === 'original' && <Code value={sample(original)} total={single ? 1 : original.length} />}
        {view === 'tables' && (
          <Tables data={result.slice(0, 500)} all={result} total={result.length} rootName={rootName} stateKey="dbLoad:reshape" />
        )}
        {view === 'graph' && (
          <>
            {!single && result.length > GRAPH_ITEMS && <p className="cv-note">{t('converter.preview.sample', { count: GRAPH_ITEMS })}</p>}
            <div className="cv-canvas"><JsonGraph data={graphData} /></div>
          </>
        )}
      </div>
    </section>
  )
}

// ------------------------------------------------------------------ page

const Reshape = () => {
  const { t } = useTranslation()
  const [work, setWork] = useSessionState('reshape', null)
  const [view, setView] = useSessionState('reshapeView', 'result')
  const [history, setHistory] = useState([])
  const [selected, setSelected] = useState(() => new Set())
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [dragging, setDragging] = useState(false)
  const dragDepth = useRef(0)
  const fileInput = useRef(null)
  const [applied, setApplied] = useState(null)
  const shared = useSharedStructure('json')
  const { markApplied } = shared
  const sharedData = shared.data
  const sharedName = shared.name

  const load = useCallback((text, fileName, { sample = false } = {}) => {
    const parsed = parseJsonBody(text)
    if (!parsed.ok || parsed.value === undefined) {
      setError(parsed.line
        ? t('reshape.errors.invalidJsonAt', { line: parsed.line, column: parsed.column })
        : t('reshape.errors.invalidJson'))
      return
    }
    const input = normalizeInput(parsed.value)
    if (input.error) { setError(t(`reshape.errors.${input.error}`)); return }
    const shape = inferShape(input.items)
    const next = { fileName, items: input.items, single: input.single, shape, initial: shape, missing: 'omit' }
    if (sharedData && !sample) {
      // opened from a link: the structure goes on every file; undo gives the plain keys back
      const { nodes, added, missing } = applyStructure(sharedData, input.items, shape)
      setWork({ ...next, ...sharedData.options, shape: nodes })
      setHistory([shape])
      setApplied({ name: sharedName, missing, added, shared: true })
      markApplied()
    } else {
      setWork(next)
      setHistory([])
      setApplied(null)
    }
    setSelected(new Set())
    setError('')
    setNotice('')
  }, [setWork, t, sharedData, sharedName, markApplied])

  const openFile = useCallback((file) => {
    if (!/\.json$/i.test(file.name)) {
      setError(t('reshape.errors.notJsonFile', { name: file.name }))
      return
    }
    file.text().then((text) => load(text, file.name)).catch(() => setError(t('converter.errors.unreadable', { name: file.name })))
  }, [load, t])

  const shape = work?.shape
  const result = useMemo(() => (work ? reshape(work.items, work.shape, { missing: work.missing }) : []), [work])
  const counts = useMemo(() => (work ? presence(work.items, work.shape) : new Map()), [work?.items, work?.shape]) // eslint-disable-line react-hooks/exhaustive-deps
  const rootOutput = work?.output ?? { root: 'array', rootKey: 'data' }
  const output = useMemo(() => (work?.single ? result[0] : wrapOutput(result, rootOutput)), [result, work?.single, rootOutput])
  const issues = useMemo(
    () => (work ? typeIssues((field) => work.items.map((item) => getPath(item, field.source)).filter((v) => v !== undefined), work.shape) : new Map()),
    [work?.items, work?.shape] // eslint-disable-line react-hooks/exhaustive-deps
  )
  const applySaved = (data, name, fromLink = false) => {
    const { nodes, added, missing } = applyStructure(data, work.items, inferShape(work.items))
    commit(nodes)
    setWork((w) => ({ ...w, missing: data.options?.missing ?? w.missing, output: data.options?.output ?? w.output }))
    setSelected(new Set())
    setApplied({ name, missing, added, shared: fromLink })
    if (fromLink) markApplied()
  }
  const hasFields = shape ? includedCount(shape) > 0 : false

  // ---- edits
  const commit = useCallback((next) => {
    setHistory((h) => [...h.slice(-49), shape])
    setWork((w) => ({ ...w, shape: next }))
    setNotice('')
  }, [shape, setWork])

  const errorText = (code) => t(`converter.errors.${code}`)
  const actions = {
    rename: (nodeId, key) => {
      const r = renameNode(shape, nodeId, key)
      if (r.error) return errorText(r.error)
      commit(r.nodes)
      return null
    },
    group: (ids, key) => {
      const r = groupNodes(shape, ids, key)
      if (r.error) return errorText(r.error)
      commit(r.nodes)
      return null
    },
    ungroup: (nodeId) => {
      const r = ungroupNode(shape, nodeId)
      if (r.error) setNotice(errorText(r.error))
      else commit(r.nodes)
    },
    moveOut: (nodeId) => {
      const r = moveOut(shape, nodeId)
      if (r.error) setNotice(errorText(r.error))
      else commit(r.nodes)
    },
    move: (nodeId, step) => {
      const r = moveNode(shape, nodeId, step)
      if (r.nodes !== shape) commit(r.nodes)
    },
    setInclude: (ids, include) => commit(setIncluded(shape, ids, include)),
    setType: (nodeId, type) => {
      const r = setFieldType(shape, nodeId, type)
      if (!r.error) commit(r.nodes)
    },
    concat: (ids, options) => {
      const r = concatNodes(shape, ids, options)
      if (r.error) return errorText(r.error)
      commit(r.nodes)
      return null
    },
    updateConcat: (id, options) => {
      const r = updateConcat(shape, id, options)
      if (r.error) return errorText(r.error)
      commit(r.nodes)
      return null
    },
    split: (id) => {
      const r = splitConcat(shape, id)
      if (r.error) setNotice(errorText(r.error))
      else commit(r.nodes)
    },
  }

  const undo = useCallback(() => {
    const last = history[history.length - 1]
    if (!last) return
    setWork((w) => ({ ...w, shape: last }))
    setHistory(history.slice(0, -1))
    setSelected(new Set())
  }, [history, setWork])

  const reset = () => {
    if (!window.confirm(t('reshape.resetConfirm'))) return
    commit(work.initial)
    setSelected(new Set())
  }

  useEffect(() => {
    const onKey = (e) => {
      if (!(e.ctrlKey || e.metaKey) || e.key.toLowerCase() !== 'z' || e.shiftKey) return
      if (e.target.closest?.('input, textarea, select, [contenteditable]')) return
      e.preventDefault()
      undo()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [undo])

  // where each key comes from: shown when it moved or was renamed, or when some items lack it
  const sourceInfo = useCallback((node, path) => {
    const total = work.items.length
    if (node.kind === 'group') {
      if (!node.origin) return { label: t('reshape.source.newGroup'), title: t('reshape.source.newGroupTitle'), changed: true }
      const from = dotted(node.origin)
      return from !== dotted(path) ? { label: t('reshape.source.from', { path: from }), title: from, changed: true } : null
    }
    if (node.kind === 'concat') return null
    const from = dotted(originOf(node))
    if (from !== dotted(path)) return { label: t('reshape.source.from', { path: from }), title: from, changed: true }
    const n = counts.get(node.id) ?? total
    if (n < total) return { label: t('reshape.source.inSome', { count: n, total }), title: t('reshape.source.inSomeTitle', { count: n, total }) }
    return null
  }, [work, counts, t])

  const dropHandlers = {
    onDragEnter: (e) => {
      if (!e.dataTransfer.types.includes('Files')) return
      dragDepth.current++
      setDragging(true)
    },
    onDragLeave: () => {
      dragDepth.current = Math.max(0, dragDepth.current - 1)
      if (dragDepth.current === 0) setDragging(false)
    },
    onDragOver: (e) => e.preventDefault(),
    onDrop: (e) => {
      e.preventDefault()
      dragDepth.current = 0
      setDragging(false)
      const files = e.dataTransfer.files
      if (files.length === 0) return
      if (files.length > 1) { setError(t('converter.errors.oneFile')); return }
      openFile(files[0])
    },
  }

  const keyCount = shape ? includedCount(shape) : 0

  return (
    <main className={`field cv cv--field rs${work ? '' : ' rs--empty'}${dragging ? ' is-dragging' : ''}`} {...dropHandlers}>
      {dragging && <div className="cv-dropveil" aria-hidden="true"><span>{t('converter.empty.dropHere')}</span></div>}

      {(!work || shared.pending || shared.status === 'error') && (
        <SharedBanner shared={shared} onApply={work ? () => applySaved(shared.data, shared.name, true) : undefined} />
      )}

      {!work
        ? <OpenJson onText={load} onSample={() => load(JSON.stringify(SAMPLE), 'orders-sample.json', { sample: true })} error={error} setError={setError} />
        : <>
          <header className="cv-bar">
            <div className="cv-file">
              <span className="cv-file__icon rs-file__icon" aria-hidden="true">{'{ }'}</span>
              <div className="cv-file__text">
                <h1 className="cv-file__name" dir="auto">{work.fileName}</h1>
                <p className="cv-file__meta">
                  {work.single ? t('reshape.oneObject') : t('reshape.objects', { count: work.items.length })}, {t('reshape.keys', { count: keyCount })}
                </p>
              </div>
              <button type="button" className="cv-link" onClick={() => fileInput.current?.click()}>{t('converter.file.replace')}</button>
              <input ref={fileInput} type="file" hidden accept=".json,application/json"
                onChange={(e) => {
                  const file = e.target.files?.[0]
                  e.target.value = ''
                  if (file) openFile(file)
                }} />
            </div>
            <div className="cv-bar__edit">
              <button type="button" className="cv-btn cv-btn--quiet" onClick={undo} disabled={history.length === 0} title={t('converter.file.undoTitle')}>
                <UndoIcon />{t('converter.file.undo')}
              </button>
              <button type="button" className="cv-btn cv-btn--quiet" onClick={reset} disabled={history.length === 0 && work.shape === work.initial}>
                {t('converter.file.reset')}
              </button>
              <MappingsMenu
                kind="json"
                defaultName={work.fileName.replace(/\.[^.]+$/, '')}
                getData={() => ({ shape: work.shape, options: { missing: work.missing, output: rootOutput } })}
                onApply={applySaved}
              />
              <button type="button" className="cv-btn cv-btn--quiet" onClick={() => { setWork(null); setError(''); setApplied(null) }}>
                {t('reshape.close')}
              </button>
            </div>
            <Actions json={output} items={result} fileName={work.fileName} disabled={!hasFields} />
          </header>

          {error && <p className="cv-banner cv-banner--error" role="alert">{error}</p>}
          {applied && (
            <div className="cv-banner cv-banner--ok" role="status">
              <span>
                {t('mappings.applied', { name: applied.name })}
                {applied.missing.length > 0 && <> {t('mappings.missingKeys', { count: applied.missing.length, names: applied.missing.join(', ') })}</>}
                {applied.added.length > 0 && <> {t('mappings.addedKeys', { count: applied.added.length, names: applied.added.join(', ') })}</>}
              </span>
              <span className="sh-banner__actions">
                {applied.shared && shared.status === 'ready' && (
                  <button type="button" className="cv-link" onClick={() => { shared.dismiss(); setApplied(null) }}>{t('share.stopApplying')}</button>
                )}
                <button type="button" className="cv-link" onClick={() => setApplied(null)}>{t('mappings.dismiss')}</button>
              </span>
            </div>
          )}

          <div className="rs-grid">
            <div className="rs-grid__keys">
              {notice && <p className="cv-banner cv-banner--error" role="alert">{notice}</p>}
              <KeysPanel
                shape={shape}
                selected={selected}
                setSelected={setSelected}
                actions={actions}
                sourceInfo={sourceInfo}
                issues={issues}
                title={t('reshape.keysTitle')}
                help={t('reshape.keysHelp')}
                sample={(parts) => work.items.slice(0, 3).map((item) => parts.map((p) => getPath(item, p.source)))}
              />
            </div>
            <Preview
              result={result}
              original={work.items}
              single={work.single}
              missing={work.missing}
              setMissing={(missing) => setWork((w) => ({ ...w, missing }))}
              output={rootOutput}
              rootName={work.fileName.replace(/\.[^.]+$/, '') || 'data'}
              setOutput={work.single ? null : (o) => setWork((w) => ({ ...w, output: o }))}
              view={view}
              setView={setView}
            />
          </div>
        </>}
    </main>
  )
}

export default Reshape
