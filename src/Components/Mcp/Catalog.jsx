"use client";

import React, { useId, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { CATALOG, searchCatalog } from '../../utils/mcp/catalog'
import { SignInLink, useSignedIn } from '../SignedIn'
import './catalog.css'

const FIRST = ['notion', 'linear', 'stripe'].map((id) => CATALOG.find((entry) => entry.id === id).name)
const services = new Set(CATALOG.map(({ service }) => service)).size

/** What the user must have before picking an entry. */
const needOf = ({ signIn, ownApp }) => (ownApp ? 'ownApp' : signIn)

const Entry = ({ entry, disabled, onPick }) => {
  const { t } = useTranslation()
  const id = useId()
  const signedIn = useSignedIn()
  const { service, name, region, docs, url, via } = entry
  const label = <><bdi>{name}</bdi>{region && <span className="mc-catalog__region"> {t(`mcp.catalog.region.${region}`)}</span>}</>
  // the browser can't reach it: without an account, connecting could only fail
  const needsAccount = via === 'server' && !signedIn
  const props = { id: `${id}-name`, className: 'mc-catalog__name', 'aria-describedby': `${id}-about` }
  return (
    <li className="mc-catalog__entry">
      {needsAccount
        ? <SignInLink {...props}>{label}</SignInLink>
        : <button type="button" {...props} disabled={disabled} onClick={() => onPick(url, { via })}>{label}</button>}
      <p id={`${id}-about`} className="mc-catalog__about">
        {t(`mcp.catalog.about.${service}`)}{' '}
        <span className="mc-catalog__need">{t(`mcp.catalog.needs.${needOf(entry)}`)}{needsAccount && ` ${t('mcp.catalog.needs.account')}`}</span>
      </p>
      <a id={`${id}-docs`} className="mc-catalog__docs" href={docs} target="_blank" rel="noreferrer" aria-labelledby={`${id}-docs ${id}-name`}>
        {t('mcp.catalog.docs')}
      </a>
    </li>
  )
}

/** Known MCP servers to start from. onPick(url, { via }) connects to one; via: "browser", or "server" when it refuses browsers. */
const Catalog = ({ disabled, onPick }) => {
  const { t } = useTranslation()
  const id = useId()
  const [search, setSearch] = useState('')
  const groups = searchCatalog(search, ({ service }) => t(`mcp.catalog.about.${service}`))
  return (
    <details className="cv-panel ax-options mc-catalog">
      <summary className="ax-options__head">
        {t('mcp.catalog.title')}
        <span className="mc-catalog__some">{t('mcp.catalog.some', { names: FIRST.join(t('mcp.catalog.comma')), count: services - FIRST.length })}</span>
      </summary>
      <div className="ax-options__body">
        <input type="search" className="cv-input mc-catalog__search" value={search} aria-label={t('mcp.catalog.search')}
          placeholder={t('mcp.catalog.search')} onChange={(e) => setSearch(e.target.value)} />
        <div className="mc-catalog__groups">
          {groups.map(({ category, entries }) => (
            <section key={category} aria-labelledby={`${id}-${category}`}>
              <h2 className="mc-catalog__category" id={`${id}-${category}`}>{t(`mcp.catalog.categories.${category}`)}</h2>
              <ul className="mc-catalog__list">
                {entries.map((entry) => <Entry key={entry.id} entry={entry} disabled={disabled} onPick={onPick} />)}
              </ul>
            </section>
          ))}
        </div>
        <p role="status" className="ax-note">{groups.length === 0 ? t('mcp.catalog.none') : ''}</p>
        <p className="ax-note">{t('mcp.catalog.note')}</p>
      </div>
    </details>
  )
}

export default Catalog
