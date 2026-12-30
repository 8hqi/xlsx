"use client";

import React, { useId, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { statusOf } from '../../utils/mcp/rowCalls'

/**
 * Trying one row, then sending the others.
 * tried: { index, outcome } of the try made with the matching on screen; agreed: how many calls the user agreed to, or 0
 */
const Send = ({ source, host, live, fromBrowser, plan, sent, tried, agreed, running, stopping, stopped, progress, blocked, onAgree, onTry, onSend, onStop }) => {
  const { t } = useTranslation()
  const id = useId()
  const [typed, setTyped] = useState(null) // null: the first row that can go
  const waiting = plan.filter((row) => statusOf(row, sent) === 'waiting')
  const sendable = plan.filter(({ args }) => args).length
  const finished = plan.length - waiting.length - plan.filter((row) => statusOf(row, sent) === 'left').length
  const first = waiting[0]
  const wanted = typed === null ? first : plan[Number(typed) - 1]
  const wantedStatus = wanted && statusOf(wanted, sent)
  const passed = tried?.outcome.status === 'done' && !tried.outcome.byUser
  const count = waiting.length
  const ready = live && !blocked && !running

  return (
    <>
      {!passed && (
        <form className="em-try" noValidate onSubmit={(e) => { e.preventDefault(); if (ready && wantedStatus === 'waiting') { setTyped(null); onTry(wanted) } }}>
          <h3 className="mc-detail__title">{t('excelToMcp.try.title')}</h3>
          <p className="ax-note">{t('excelToMcp.try.text', { host })}</p>
          <label className="at-field em-number" htmlFor={`${id}-row`}><span>{t('excelToMcp.try.row', { total: plan.length })}</span>
            <input id={`${id}-row`} className="cv-input" type="number" min={1} max={plan.length} step={1} value={typed ?? (first ? first.index + 1 : '')}
              aria-describedby={`${id}-row-help`} disabled={running} onChange={(e) => setTyped(e.target.value)} />
          </label>
          <p id={`${id}-row-help`} className={wantedStatus === 'waiting' ? 'ax-note' : 'ax-note ax-note--warn'}>
            {wantedStatus === 'waiting' ? t('excelToMcp.try.exact') : t(`excelToMcp.try.${!wanted ? (count ? 'noRow' : 'nothing') : wantedStatus === 'left' ? 'left' : 'already'}`)}
          </p>
          {wantedStatus === 'waiting' && (
            <pre className="mc-words em-json" dir="ltr" tabIndex={0} aria-label={t('excelToMcp.try.exact')}>{JSON.stringify({ name: source.name, arguments: wanted.args }, null, 2)}</pre>
          )}
          <button type="submit" className="cv-btn cv-btn--primary mc-go" disabled={!ready || wantedStatus !== 'waiting'}>
            {t('excelToMcp.try.go', { row: wanted ? wanted.index + 1 : '' })}
          </button>
        </form>
      )}

      <div role="status">
        {passed && (
          <div className="em-try">
            <p className="cv-banner cv-banner--ok">{t('excelToMcp.try.done', { row: tried.index + 1 })}</p>
            <p className="ax-note">{t('excelToMcp.try.answer', { host })}</p>
            <pre className="mc-words em-json" dir="auto" tabIndex={0}>{tried.outcome.text || t('excelToMcp.try.noText')}</pre>
          </div>
        )}
      </div>
      {tried && !passed && tried.outcome.status !== 'sending' && (
        <div className="cv-banner cv-banner--error" role="alert">
          <p>{t(tried.outcome.status === 'uncertain' ? 'excelToMcp.try.uncertain' : 'excelToMcp.try.refused', { row: tried.index + 1 })}</p>
          {tried.outcome.message && <pre className="mc-words" dir="auto" tabIndex={0}>{tried.outcome.message}</pre>}
        </div>
      )}

      {passed && count > 0 && !running && (
        <label className="mc-agree">
          <input type="checkbox" className="cv-check" checked={agreed >= count} disabled={blocked} onChange={(e) => onAgree(e.target.checked ? count : 0)} />
          <span>{t('excelToMcp.send.agree', { count, tool: source.title, host })}</span>
        </label>
      )}
      {passed && count > 0 && !running && fromBrowser && <p className="ax-note">{t('excelToMcp.send.browser')}</p>}
      {running && progress && (
        <div className="em-progress">
          <label htmlFor={`${id}-progress`}>{t('excelToMcp.send.progress', { done: finished, total: sendable })}</label>
          <progress id={`${id}-progress`} className="ax-progress__bar" value={finished} max={sendable} />
          {stopping && <p className="ax-note">{t('excelToMcp.send.stopping')}</p>}
        </div>
      )}
      {stopped && !running && (
        <div className={`cv-banner${stopped.stopped === 'failures' ? ' cv-banner--error' : ''}`} role="alert">
          <p>{t(`excelToMcp.stopped.${stopped.stopped}`)}</p>
          {stopped.error?.retryAfter > 0 && <p>{t('excelToMcp.stopped.wait', { count: Math.ceil(stopped.error.retryAfter / 60_000) })}</p>}
        </div>
      )}
      {!live && <p className="ax-note ax-note--warn">{t('excelToMcp.send.reconnect', { host, tool: source.title })}</p>}
      <div className="mc-actions">
        {running
          ? <button type="button" className="cv-btn" disabled={stopping} onClick={onStop}>{t('apiToExcel.stop')}</button>
          : (count > 0 || !passed) && (
            <button type="button" className="cv-btn cv-btn--primary em-send" disabled={!ready || !passed || agreed < count || count === 0} aria-describedby={passed ? undefined : `${id}-gate`} onClick={onSend}>
              {t(stopped ? 'excelToMcp.send.continue' : 'excelToMcp.send.others', { count })}
            </button>
          )}
      </div>
      {!passed && count > 1 && <p className="ax-note" id={`${id}-gate`}>{t('excelToMcp.send.gate')}</p>}
      {passed && count === 0 && !running && <p className="ax-note" role="status">{t('excelToMcp.send.all')}</p>}
    </>
  )
}

export default Send
