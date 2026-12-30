"use client";

import React, { useEffect, useId, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { applyJoins, toRows } from '../../utils/joinSources'
import JoinSetup from './JoinSetup'
import JoinSource from './JoinSource'
import './join.css'

const NONE = []
let made = 0

/**
 * Adds the columns of another source to the rows, by a common key.
 * items: the rows extracted; name: of their source; mcp: the connection (useMcpServer), to read another tool of the same server.
 * onItems(rows) gives the joined rows, onItems(null) goes back to the extracted ones.
 */
const Join = ({ items, name, mcp, disabled, onItems }) => {
  const { t } = useTranslation()
  const id = useId()
  const [open, setOpen] = useState(false)
  const [other, setOther] = useState(null) // the second source: { id, name, items }
  const [state, setState] = useState(null) // { items, joins, rows, dropped }: what applyJoins gave for these rows
  const button = useRef(null)
  const panel = useRef(null)
  const moved = useRef(false)

  // joins made for other rows are not kept
  const current = state?.items === items ? state : null
  const joins = current?.joins ?? NONE
  const rows = useMemo(() => current?.rows ?? toRows(items), [current, items])

  // the focus follows what opens and closes
  useEffect(() => {
    if (!moved.current) return
    moved.current = false
    if (open) panel.current?.focus()
    else button.current?.focus()
  }, [open, joins])

  const change = (wanted) => {
    const next = applyJoins(items, wanted)
    setState({ items, ...next })
    onItems(next.joins.length ? next.rows : null)
    moved.current = true
  }
  const show = (on) => { moved.current = true; setOther(null); setOpen(on) }
  const add = (join) => { show(false); change([...joins, { ...join, id: ++made }]) }

  return (
    <section className="db-step jn" aria-label={t('mcp.join.label')}>
      {joins.length > 0 && (
        <ul className="jn-list">
          {joins.map((join) => (
            <li key={join.id}>
              <span className="jn-list__text">
                <strong><bdi>{join.name}</bdi></strong>
                <span>{t('mcp.join.added', { count: join.columns.length })} {t('mcp.join.report.matched', { count: join.report.matched, total: join.report.matched + join.report.unmatched + join.report.blank })}</span>
              </span>
              <button type="button" className="cv-btn cv-btn--small" disabled={disabled} aria-label={t('mcp.join.removeNamed', { name: join.name })}
                onClick={() => change(joins.filter((j) => j !== join))}>{t('mcp.join.remove')}</button>
            </li>
          ))}
        </ul>
      )}
      <div role="status" className="jn-said">
        {joins.length > 0 && <p>{t('mcp.join.now', { count: rows.length })}</p>}
        {current?.dropped.map((join) => <p key={join.id} className="ax-note ax-note--warn">{t('mcp.join.dropped', { name: join.name })}</p>)}
      </div>

      {open
        ? (
          <div className="jn-panel" ref={panel} tabIndex={-1} role="group" aria-labelledby={`${id}-title`}>
            <div className="db-step__bar">
              <h3 className="mc-detail__title" id={`${id}-title`}>{t('mcp.join.title')}</h3>
              <button type="button" className="cv-btn cv-btn--small cv-btn--quiet" onClick={() => show(false)}>{t('mcp.join.cancel')}</button>
            </div>
            <p className="db-step__text">{t('mcp.join.text')}</p>
            <JoinSource mcp={mcp} disabled={disabled} onRead={setOther} />
            {other?.items.length > 0 && <JoinSetup key={other.id} rows={rows} base={items} name={name} other={other} disabled={disabled} onApply={add} />}
          </div>
        )
        : <button type="button" ref={button} className="cv-btn cv-btn--small mc-go" disabled={disabled} onClick={() => show(true)}>{t(joins.length ? 'mcp.join.another' : 'mcp.join.open')}</button>}
    </section>
  )
}

export default Join
