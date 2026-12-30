"use client";

import React, { useId, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { CloseIcon } from '../Converter/icons'
import { hostOf } from './Connection'

/** From the message to where the rows are written. */
const toWriting = () => {
  const place = document.querySelector('.mc-write')
  if (!place) return
  place.tabIndex = -1
  place.focus({ preventScroll: true })
  place.scrollIntoView({ block: 'center' })
}

/** Where the recipe being run is, and what it needs from the user. */
const Replay = ({ replay, mcp, rows, missing, gone, keys, onAgree, onCancel, onOpenFile }) => {
  const { t } = useTranslation()
  const { name, recipe, step, problem, note, partial, source, handle, error } = replay
  const host = recipe ? hostOf(recipe.url) : ''
  const file = recipe?.destination.name
  const notes = step === 'ready' && rows > 0 ? [
    partial && t(`mcp.recipes.notes.${recipe.destination.mode === 'replace' ? 'partialReplace' : 'partial'}`, { count: rows }),
    note && t(`mcp.recipes.notes.${note}`, { name: note === 'sheetGone' ? recipe.destination.sheet : recipe.destination.table ?? '' }),
    ...(missing ?? []).map(({ column, path }) => t('mcp.recipes.notes.missing', { column, path })),
    gone?.length > 0 && t('mcp.recipes.notes.columnsGone', { names: gone.join(', ') }),
    keys && t('mcp.recipes.notes.keys', { names: keys.join(', ') }),
  ].filter(Boolean) : []

  return (
    <div className="rc-now">
      <div role="status">
        {step === 'connect' && <p>{mcp.busy || !mcp.failure ? t('mcp.recipes.steps.connect', { name, host }) : t('mcp.recipes.steps.waiting', { name, host })}</p>}
        {step === 'agree' && <p>{t('mcp.recipes.steps.agree', { name, tool: source.title })}</p>}
        {step === 'read' && <p>{t('mcp.recipes.steps.read', { name })}</p>}
        {step === 'access' && <p>{t('mcp.recipes.steps.access', { file })}</p>}
        {step === 'file' && <p>{t(handle ? 'mcp.recipes.steps.open' : 'mcp.recipes.steps.choose', { file })}</p>}
        {step === 'stopped' && <p>{t('mcp.recipes.steps.stopped', { name })}</p>}
        {step === 'ready' && <p>{rows > 0 ? t('mcp.recipes.steps.ready', { name }) : t('mcp.recipes.steps.nothing', { name, host })}</p>}
      </div>
      {step === 'failed' && (problem
        ? <p className="rc-problem" role="alert">{t(`mcp.recipes.problems.${problem.code}`, { names: problem.names.join(', '), name, host })}</p>
        : <p role="status">{t('mcp.recipes.steps.failed', { name })}</p>)}
      {error && <p className="rc-problem" role="alert">{t(`mcp.write.errors.${error}`)}</p>}
      {notes.length > 0 && <ul className="rc-notes">{notes.map((text) => <li key={text}>{text}</li>)}</ul>}
      <div className="mc-actions">
        {step === 'agree' && <button type="button" className="cv-btn cv-btn--primary" onClick={onAgree}>{t('mcp.recipes.run')}</button>}
        {step === 'file' && handle && <button type="button" className="cv-btn cv-btn--primary" onClick={onOpenFile}>{t('mcp.recipes.openFile', { file })}</button>}
        {step === 'ready' && rows > 0 && <button type="button" className="cv-btn cv-btn--primary" onClick={toWriting}>{t('mcp.recipes.toWriting')}</button>}
        {(step === 'agree' || (step === 'connect' && !mcp.busy)) && <button type="button" className="cv-btn" onClick={onCancel}>{t('apiTester.cancel')}</button>}
      </div>
    </div>
  )
}

/**
 * The recipes of the user: run one again, or delete it.
 * recipes: of useRecipes; replay: of useReplay, with what it could not put back (missing, gone, keys: see replay.js); rows: how many were read
 */
const Recipes = ({ recipes, replay, mcp, onUpdate, onCancel, ...rest }) => {
  const { t, i18n } = useTranslation()
  const id = useId()
  const title = useRef(null)
  const [deleting, setDeleting] = useState(null)
  const [busy, setBusy] = useState(false)
  const [said, setSaid] = useState(null) // { error?, text }
  const { signedIn, list, failed, load } = recipes
  if (!signedIn || (!failed && !list?.length && !said && !busy)) return null

  const date = (iso) => new Date(iso).toLocaleDateString(i18n.language, { day: 'numeric', month: 'short', year: 'numeric' })
  const remove = async (saved) => {
    setBusy(true)
    const gone = await recipes.remove(saved)
    if (gone && replay?.id === saved.id) onCancel()
    setBusy(false)
    setDeleting(null)
    setSaid(gone ? { text: t('mcp.recipes.deleted', { name: saved.name }) } : { error: true, text: t('mcp.recipes.errors.delete') })
    title.current?.focus()
  }

  return (
    <section className="cv-panel rc" aria-labelledby={id}>
      <h2 className="cv-panel__title" id={id} ref={title} tabIndex={-1}>{t('mcp.recipes.title')}</h2>
      {failed && (
        <div className="cv-banner cv-banner--error rc-failed" role="alert">
          <span>{t('mcp.recipes.errors.load')}</span>
          <button type="button" className="cv-btn cv-btn--small" onClick={load}>{t('mcp.recipes.retry')}</button>
        </div>
      )}
      {list?.length > 0 && (
        <ul className="rc-list">
          {list.map((saved) => (
            <li key={saved.id} className={`rc-item${replay?.id === saved.id ? ' is-on' : ''}`}>
              <span className="rc-item__text">
                <bdi className="rc-item__name">{saved.name}</bdi>
                <span className="rc-item__about"><bdi dir="ltr">{hostOf(saved.data?.url ?? '')}</bdi> · {t('mappings.updated', { date: date(saved.updatedAt) })}</span>
              </span>
              {deleting === saved.id
                ? <span className="rc-item__tools">
                  <button type="button" className="cv-btn cv-btn--small cv-btn--danger" autoFocus disabled={busy}
                    aria-label={t('mappings.deleteNamed', { name: saved.name })} onClick={() => remove(saved)}>{t('mappings.delete')}</button>
                  <button type="button" className="cv-btn cv-btn--small" onClick={() => { setDeleting(null); title.current?.focus() }}>{t('apiTester.cancel')}</button>
                </span>
                : <span className="rc-item__tools">
                  <button type="button" className="cv-btn cv-btn--small cv-btn--primary" disabled={Boolean(mcp.busy)}
                    aria-label={t('mcp.recipes.updateNamed', { name: saved.name })} onClick={() => { setSaid(null); onUpdate(saved) }}>{t('mcp.recipes.update')}</button>
                  <button type="button" className="cv-icon-btn" aria-label={t('mappings.deleteNamed', { name: saved.name })}
                    title={t('mappings.deleteNamed', { name: saved.name })} onClick={() => { setSaid(null); setDeleting(saved.id) }}><CloseIcon /></button>
                </span>}
            </li>
          ))}
        </ul>
      )}
      {list?.length > 0 && !replay && <p className="ax-note">{t('mcp.recipes.help')}</p>}
      {said && <p className={said.error ? 'rc-problem' : 'ax-note'} role={said.error ? 'alert' : 'status'}>{said.text}</p>}
      {replay && <Replay replay={replay} mcp={mcp} onCancel={onCancel} {...rest} />}
    </section>
  )
}

export default Recipes
