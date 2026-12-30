"use client";

import React, { useEffect, useId, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { CaretIcon, ConcatIcon, DownIcon, EyeIcon, OutIcon, PencilIcon, SplitIcon, UngroupIcon, UpIcon } from './icons'
import ConcatDialog from './ConcatDialog'
import { VALUE_TYPES, findNode, identityInfo, suggestConcatKey } from '../../utils/converter'
import './lists.css'

const RenameInput = ({ initial, onSave, onCancel, label }) => {
  const [value, setValue] = useState(initial)
  const [error, setError] = useState('')
  const ref = useRef(null)
  const id = useId()
  useEffect(() => { ref.current?.select() }, [])

  const save = () => {
    if (value === initial) return onCancel()
    const result = onSave(value)
    if (result) setError(result)
  }

  return (
    <span className="cv-rename">
      <input
        ref={ref}
        className="cv-input cv-input--key"
        value={value}
        dir="ltr"
        spellCheck="false"
        autoComplete="off"
        aria-label={label}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${id}-err` : undefined}
        onChange={(e) => { setValue(e.target.value); setError('') }}
        onKeyDown={(e) => {
          if (e.key === 'Enter') { e.preventDefault(); save() }
          if (e.key === 'Escape') { e.preventDefault(); onCancel() }
        }}
        onBlur={() => (error ? onCancel() : save())}
      />
      {error && <span className="cv-field-error" id={`${id}-err`} role="alert">{error}</span>}
    </span>
  )
}

const IconButton = ({ label, onClick, disabled, children }) => (
  <button type="button" className="cv-icon-btn" title={label} aria-label={label} onClick={onClick} disabled={disabled}>
    {children}
  </button>
)

const KeyIcon = () => (
  <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" focusable="false"
    fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
    <circle cx="5" cy="11" r="2.75" /><path d="M7 9l6-6M10.5 5.5l2 2" />
  </svg>
)

const KeyItem = ({ node, index, count, parent, path, inList = false, ctx }) => {
  const { t } = useTranslation()
  const { selected, toggle, editing, setEditing, rename, move, moveOut, ungroup, setInclude, sourceInfo, folded, fold, editConcat, split, setType, issues, setList, setIdentify, identity, conflicts } = ctx
  const issue = issues?.get(node.id)
  const isGroup = node.kind === 'group'
  const isConcat = node.kind === 'concat'
  const sep = isConcat ? (node.separator === '' ? ' + ' : ` ${node.separator.replace(/ /g, '␣')} `) : ''
  const out = !isGroup && !node.include
  const keyPath = [...path, node.key]
  const source = sourceInfo?.(node, keyPath)
  const isFolded = isGroup && folded.has(node.id)
  // a list inside a list is a plain group
  const isList = isGroup && !inList && node.list === true
  const [open, close] = isList ? ['[', ']'] : ['{', '}']
  const canList = isGroup && !inList && Boolean(setList)
  const conflict = conflicts?.get(node.id)

  return (
    <li className={`cv-key${isGroup ? ' cv-key--group' : ''}${isConcat ? ' cv-key--concat' : ''}${out ? ' is-out' : ''}${selected.has(node.id) ? ' is-picked' : ''}`}>
      <div className={`cv-key__row${canList ? ' cvl-row' : ''}`}>
        {isGroup && (
          <button type="button" className="cv-icon-btn cv-key__fold" aria-expanded={!isFolded}
            aria-label={t(isFolded ? 'converter.keys.expand' : 'converter.keys.collapse', { key: node.key })}
            onClick={() => fold(node.id)}>
            <CaretIcon open={!isFolded} />
          </button>
        )}
        <input
          type="checkbox"
          className="cv-check"
          checked={selected.has(node.id)}
          onChange={() => toggle(node.id)}
          aria-label={t('converter.keys.select', { key: node.key })}
        />
        {editing === node.id
          ? <RenameInput
            initial={node.key}
            label={t('converter.keys.rename', { key: node.key })}
            onSave={(value) => rename(node.id, value)}
            onCancel={() => setEditing(null)}
          />
          : <button
            type="button"
            className="cv-key__name"
            dir="ltr"
            title={t('converter.keys.rename', { key: node.key })}
            onClick={() => setEditing(node.id)}
          >
            {node.key}
            {isGroup && <span className="cv-key__brace">{isFolded ? ` ${open} ${node.children.length} ${close}` : ` ${open} ${close}`}</span>}
          </button>}

        {canList && (
          <button type="button" className="cvl-toggle" aria-pressed={isList}
            aria-label={t('lists.toggleLabel', { key: node.key })} title={t('lists.toggleHelp')}
            onClick={() => setList(node.id, !isList)}>
            {t('lists.toggle')}
          </button>
        )}

        {isConcat && (
          <button type="button" className="cv-key__parts" dir="ltr" onClick={() => editConcat(node)}
            title={t('converter.concat.partsTitle', { parts: node.parts.map((p) => p.key).join(', '), separator: JSON.stringify(node.separator) })}>
            {node.parts.map((p, i) => (
              <React.Fragment key={p.id}>
                {i > 0 && <span className="cv-key__parts-sep">{sep}</span>}
                {p.key}
              </React.Fragment>
            ))}
          </button>
        )}

        {source?.label && (
          <span className={`cv-key__source${source.changed ? ' is-changed' : ''}`} title={source.title} dir="ltr">
            {source.label}
          </span>
        )}

        {node.kind === 'field' && setType && (
          <select
            className={`cv-key__type${(node.type ?? 'auto') !== 'auto' ? ' is-set' : ''}${issue ? ' has-issue' : ''}`}
            value={node.type ?? 'auto'}
            aria-label={t('converter.types.label', { key: node.key })}
            title={issue
              ? t('converter.types.issue', { count: issue, type: t(`converter.types.${node.type}`) })
              : t('converter.types.label', { key: node.key })}
            onChange={(e) => setType(node.id, e.target.value)}
          >
            {VALUE_TYPES.map((type) => <option key={type} value={type}>{t(`converter.types.${type}`)}</option>)}
          </select>
        )}

        {!isGroup && !inList && identity && setIdentify && (
          <button type="button" className="cv-icon-btn cvl-identify" aria-pressed={Boolean(node.identify)}
            aria-label={t('lists.identifyLabel', { key: node.key })} title={t('lists.identify')}
            onClick={() => setIdentify(node.id, !node.identify)}>
            <KeyIcon />
          </button>
        )}

        <span className="cv-key__tools">
          {!isGroup && (
            <IconButton
              label={node.include ? t('converter.keys.included') : t('converter.keys.excluded')}
              onClick={() => setInclude([node.id], !node.include)}
            >
              <EyeIcon off={!node.include} />
            </IconButton>
          )}
          <IconButton label={t('converter.keys.moveUp')} onClick={() => move(node.id, -1)} disabled={index === 0}><UpIcon /></IconButton>
          <IconButton label={t('converter.keys.moveDown')} onClick={() => move(node.id, 1)} disabled={index === count - 1}><DownIcon /></IconButton>
          {parent && (
            <IconButton label={t('converter.keys.moveOut', { group: parent.key })} onClick={() => moveOut(node.id)}><OutIcon /></IconButton>
          )}
          {isGroup && (
            <IconButton label={t('converter.keys.ungroup', { key: node.key })} onClick={() => ungroup(node.id)}><UngroupIcon /></IconButton>
          )}
          {isConcat && (
            <>
              <IconButton label={t('converter.concat.edit', { key: node.key })} onClick={() => editConcat(node)}><PencilIcon /></IconButton>
              <IconButton label={t('converter.concat.split', { key: node.key })} onClick={() => split(node.id)}><SplitIcon /></IconButton>
            </>
          )}
        </span>
      </div>

      {conflict > 0 && <p className="cvl-conflict">{t('lists.conflict', { count: conflict })}</p>}

      {isGroup && !isFolded && (
        <ul className="cv-keys__list">
          {node.children.map((child, i) => (
            <KeyItem key={child.id} node={child} index={i} count={node.children.length} parent={node} path={keyPath} inList={inList || isList} ctx={ctx} />
          ))}
        </ul>
      )}
    </li>
  )
}

// key names are read left to right, whatever the language of the sentence around them
const isolate = (text) => `\u2066${text}\u2069`

/** How the rows are merged into objects, and what it gave. */
const MergeInfo = ({ identity, info }) => {
  const { t } = useTranslation()
  const { paths, marked } = identity
  return (
    <div className="cvl-info" role="status">
      <p>
        {paths.length === 0
          ? t('lists.sameNone')
          : marked
            ? t('lists.sameKeys', { keys: isolate(paths.map((path) => path.join('.')).join(' + ')) })
            : t('lists.sameAll')}
        {info && <> <strong>{t('lists.result', {
          objects: t('lists.objects', { count: info.objects }),
          rows: t('converter.file.rows', { count: info.rows }),
        })}</strong></>}
      </p>
      {paths.length > 0 && info?.blank > 0 && <p className="cvl-info__warning">{t('lists.blank', { count: info.blank })}</p>}
    </div>
  )
}

/**
 * The structure of the output: rename, group, reorder and leave out keys.
 * sourceInfo(node, path) -> { label, title, changed } describes where a key comes from.
 * Lists (one entry per row) are offered when actions has setList and setIdentify;
 * mergeInfo is then the result of mergeReport, or null.
 */
const KeysPanel = ({ shape, sourceInfo, selected, setSelected, actions, title, help, toolbar, sample, issues, mergeInfo }) => {
  const { t } = useTranslation()
  const [editing, setEditing] = useState(null)
  const [folded, setFolded] = useState(() => new Set())
  const fold = (nodeId) => setFolded((prev) => {
    const next = new Set(prev)
    next.has(nodeId) ? next.delete(nodeId) : next.add(nodeId)
    return next
  })
  const [groupKey, setGroupKey] = useState('')
  const [groupError, setGroupError] = useState('')
  const [concatDraft, setConcatDraft] = useState(null)
  const id = useId()
  const withLists = Boolean(actions.setList)
  const identity = useMemo(() => (withLists ? identityInfo(shape) : null), [withLists, shape])

  // the selected keys, in the order they appear in the tree
  const openConcat = () => {
    const ids = []
    const visit = (list) => list.forEach((n) => {
      if (selected.has(n.id)) ids.push(n.id)
      if (n.kind === 'group') visit(n.children)
    })
    visit(shape)
    const nodes = ids.map((nid) => findNode(shape, nid)?.node).filter(Boolean)
    if (nodes.length < 2) return setGroupError(t('converter.errors.concatTwo'))
    if (nodes.some((n) => n.kind !== 'field')) return setGroupError(t('converter.errors.concatFields'))
    setConcatDraft({
      mode: 'create',
      parts: nodes.map((n) => ({ id: n.id, key: n.key, source: n.source })),
      key: suggestConcatKey(nodes.map((n) => n.key)),
      separator: ' ',
      skipEmpty: true,
    })
  }

  const editConcat = (node) => setConcatDraft({
    mode: 'edit',
    nodeId: node.id,
    parts: node.parts.map((p) => ({ id: p.id, key: p.key, source: p.source })),
    key: node.key,
    separator: node.separator,
    skipEmpty: node.skipEmpty,
  })

  const submitConcat = (values) => {
    const error = concatDraft.mode === 'edit'
      ? actions.updateConcat(concatDraft.nodeId, values)
      : actions.concat(values.order, values)
    if (error) return error
    if (concatDraft.mode === 'create') setSelected(new Set())
    setConcatDraft(null)
    return null
  }

  useEffect(() => { setGroupError('') }, [selected, groupKey])

  const toggle = (nodeId) => setSelected((prev) => {
    const next = new Set(prev)
    next.has(nodeId) ? next.delete(nodeId) : next.add(nodeId)
    return next
  })

  const rename = (nodeId, value) => {
    const error = actions.rename(nodeId, value)
    if (!error) setEditing(null)
    return error
  }

  const group = (options) => {
    const error = actions.group([...selected], groupKey, options)
    if (error) setGroupError(error)
    else { setGroupKey(''); setSelected(new Set()) }
  }

  const ctx = { selected, toggle, editing, setEditing, rename, sourceInfo, folded, fold, editConcat, issues, identity, conflicts: identity ? mergeInfo?.conflicts : null, ...actions }
  const count = selected.size

  return (
    <section className="cv-panel cv-keys" aria-labelledby={`${id}-title`}>
      <header className="cv-panel__head">
        <h2 className="cv-panel__title" id={`${id}-title`}>{title ?? t('converter.keys.title')}</h2>
        {toolbar}
      </header>

      <form className={`cv-groupbar${count > 0 ? ' is-active' : ''}`} onSubmit={(e) => { e.preventDefault(); group() }}>
        {count === 0
          ? <p className="cv-groupbar__hint">{help ?? t('converter.keys.help')}</p>
          : <>
            <div className="cv-groupbar__line">
              <strong>{t('converter.keys.selected', { count })}</strong>
              <button type="button" className="cv-link" onClick={() => actions.setInclude([...selected], true)}>{t('converter.keys.include')}</button>
              <button type="button" className="cv-link" onClick={() => actions.setInclude([...selected], false)}>{t('converter.keys.exclude')}</button>
              <button type="button" className="cv-link" onClick={() => setSelected(new Set())}>{t('converter.keys.clear')}</button>
            </div>
            <div className="cv-groupbar__line">
              <button type="button" className="cv-btn cv-btn--small" onClick={openConcat} disabled={count < 2}
                title={count < 2 ? t('converter.errors.concatTwo') : undefined}>
                <ConcatIcon />{t('converter.concat.open')}
              </button>
              <span className="cv-groupbar__or">{t('converter.keys.or')}</span>
            </div>
            <div className="cv-groupbar__line">
              <label htmlFor={`${id}-key`}>{t('converter.keys.groupUnder')}</label>
              <input
                id={`${id}-key`}
                className="cv-input cv-input--key"
                value={groupKey}
                dir="ltr"
                spellCheck="false"
                autoComplete="off"
                placeholder={t('converter.keys.groupPlaceholder')}
                aria-invalid={groupError ? true : undefined}
                aria-describedby={groupError ? `${id}-err` : undefined}
                onChange={(e) => setGroupKey(e.target.value)}
              />
              <button type="submit" className="cv-btn cv-btn--primary cv-btn--small">{t('converter.keys.group')}</button>
              {withLists && (
                <button type="button" className="cv-btn cv-btn--small" title={t('lists.toggleHelp')} onClick={() => group({ list: true })}>
                  {t('lists.group')}
                </button>
              )}
            </div>
            {groupError && <p className="cv-field-error" id={`${id}-err`} role="alert">{groupError}</p>}
          </>}
      </form>

      {concatDraft && (
        <ConcatDialog draft={concatDraft} sample={sample} onSubmit={submitConcat} onClose={() => setConcatDraft(null)} />
      )}

      {identity && <MergeInfo identity={identity} info={mergeInfo} />}

      <ul className="cv-keys__list cv-keys__root">
        {shape.map((node, i) => (
          <KeyItem key={node.id} node={node} index={i} count={shape.length} parent={null} path={[]} ctx={ctx} />
        ))}
      </ul>
    </section>
  )
}

export default KeysPanel
