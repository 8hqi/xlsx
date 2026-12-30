"use client";

import React, { useId, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { MAX_RECIPE_PAGES, cleanRecipe, holdsSecret, secretArgument, toRecipe } from '../../utils/mcp/recipe'
import { savedDestination } from '../../utils/mcp/replay'
import { SignInLink } from '../SignedIn'
import { ONLINE_KINDS } from './Destination'

/**
 * Saves what is on the page as a recipe.
 * pages: { paging, maxPages } once all the pages are read, or null: only what was really read is repeated.
 */
const SaveRecipe = ({ recipes, replay, server, source, run, pages, joined, table, destination, disabled }) => {
  const { t } = useTranslation()
  const id = useId()
  const [open, setOpen] = useState(false)
  const [typed, setTyped] = useState(null)
  const [status, setStatus] = useState(null) // { kind: 'ok' | 'error' | 'confirm', text }
  const [busy, setBusy] = useState(false)
  const { signedIn, save } = recipes
  if (!table?.columns.length) return null
  if (!signedIn) {
    return (
      <section className="db-step rc-save" aria-label={t('mcp.recipes.save')}>
        <p className="ax-note">{t('mcp.recipes.signIn')} <SignInLink /></p>
      </section>
    )
  }

  const name = typed ?? (replay?.recipe ? replay.name : source.title.slice(0, 80))
  const secret = secretArgument(run.args)
  const { paging, maxPages } = pages ?? { paging: { type: 'none' }, maxPages: 1 }
  const make = () => {
    const place = savedDestination(destination, table, ONLINE_KINDS)
    return place && toRecipe({
      url: server.url, source, args: run.args, paging, maxPages: Math.min(maxPages || 1, MAX_RECIPE_PAGES), list: run.source, table, destination: place, via: server.via,
    })
  }
  const data = make()
  const obstacle = joined ? 'joined' : holdsSecret(server.url) ? 'secretUrl' : secret ? 'secretValue' : !data ? 'noTarget' : !cleanRecipe(data) ? 'invalid' : null
  const handle = destination.kind === 'file' ? destination.file?.handle : destination.kind === 'sqlite' ? destination.db?.handle : null

  const submit = async (overwrite) => {
    const wanted = name.trim()
    if (!wanted) { setStatus({ kind: 'error', text: t('mcp.recipes.errors.name') }); return }
    setBusy(true)
    const { saved, kept, code } = await save(wanted, make(), { // a spreadsheet may have been made since this was shown
       overwrite, handle })
    setBusy(false)
    if (saved) {
      setOpen(false)
      const again = ['file', 'sqlite'].includes(destination.kind) && !kept
      setStatus({ kind: 'ok', text: [t('mcp.recipes.saved', { name: wanted }), again && t('mcp.recipes.chooseAgain')].filter(Boolean).join(' ') })
    } else if (code === 'nameTaken') setStatus({ kind: 'confirm', text: t('mcp.recipes.replaceQuestion', { name: wanted }) })
    else if (code !== 'signedOut') setStatus({ kind: 'error', text: t(`mcp.recipes.errors.${code}`) })
  }

  return (
    <section className="db-step rc-save" aria-label={t('mcp.recipes.save')}>
      {!open && <button type="button" className="cv-btn mc-go" disabled={disabled} onClick={() => { setOpen(true); setTyped(null); setStatus(null) }}>{t('mcp.recipes.save')}</button>}
      {open && (
        <>
          <p className="db-step__text">{t('mcp.recipes.saveText')}</p>
          {obstacle
            ? <p className="ax-note ax-note--warn">{t(`mcp.recipes.obstacles.${obstacle}`, { name: secret ?? '' })}</p>
            : !pages && run.paging.type !== 'none' && <p className="ax-note ax-note--warn">{t('mcp.recipes.onePage')}</p>}
          <form className="rc-form" onSubmit={(e) => { e.preventDefault(); if (!obstacle && !busy) submit(false) }}>
            <label className="at-field" htmlFor={`${id}-name`}><span>{t('mcp.recipes.name')}</span>
              <input id={`${id}-name`} className="cv-input" value={name} maxLength={80} dir="auto" autoComplete="off" autoFocus
                onChange={(e) => { setTyped(e.target.value); setStatus(null) }} />
            </label>
            <button type="submit" className="cv-btn cv-btn--primary" disabled={disabled || busy || Boolean(obstacle)}>{t('mappings.save')}</button>
            <button type="button" className="cv-btn" onClick={() => { setOpen(false); setStatus(null) }}>{t('apiTester.cancel')}</button>
          </form>
        </>
      )}
      <div role="status">
        {status?.kind === 'ok' && <p className="cv-banner cv-banner--ok">{status.text}</p>}
        {status?.kind === 'confirm' && (
          <div className="cv-banner rc-failed">
            <span>{status.text}</span>
            <button type="button" className="cv-btn cv-btn--small cv-btn--primary" disabled={busy || Boolean(obstacle)} onClick={() => submit(true)}>{t('mappings.replace')}</button>
            <button type="button" className="cv-btn cv-btn--small" onClick={() => setStatus(null)}>{t('apiTester.cancel')}</button>
          </div>
        )}
      </div>
      {status?.kind === 'error' && <p className="cv-banner cv-banner--error" role="alert">{status.text}</p>}
    </section>
  )
}

export default SaveRecipe
