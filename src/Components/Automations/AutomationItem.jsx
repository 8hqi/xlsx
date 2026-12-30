"use client";

import React, { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { errorKey } from '../../utils/automationErrors'
import { daysText, hourText, momentText } from './dates'

/** One update: when it runs, how the last run went, and what can be done with it. */
const AutomationItem = ({ item, confirmed, available, busy, onAction, onEdit }) => {
  const { t, i18n } = useTranslation()
  const [deleting, setDeleting] = useState(false)
  const lang = i18n.language
  const { name, host, hour, days, timeZone, status, running, nextRunAt, lastRunAt, lastRows, lastError, lastDetail } = item
  const time = hourText(hour, lang)
  const when = (iso) => momentText(iso, timeZone, lang)
  const active = status === 'active'

  const state = running ? t('automations.list.running')
    : status === 'failed' ? t('automations.list.stopped')
      : !active ? t('automations.list.paused')
        : confirmed ? t('automations.list.next', { date: when(nextRunAt) }) : t('automations.list.waiting')
  const last = !lastRunAt ? t('automations.list.never')
    : lastError ? t('automations.list.failedOn', { date: when(lastRunAt), reason: t(errorKey(lastError), { host }) })
      : t('automations.list.ok', { date: when(lastRunAt), count: lastRows ?? 0 })

  return (
    <li className="au-item">
      <div className="au-item__text">
        <h3 className="au-item__name"><bdi>{name}</bdi></h3>
        <p className="au-item__meta"><bdi dir="ltr">{host}</bdi> · <bdi>{item.source}</bdi> · {item.format === 'xlsx' ? 'Excel' : 'CSV'}</p>
        <p className="au-when">{days.length === 7 ? t('automations.schedule.everyDay', { time }) : t('automations.schedule.someDays', { days: daysText(days, lang), time })}</p>
        <p className={`au-state${status === 'failed' ? ' is-error' : active && !running ? ' is-on' : ''}`}>{state}</p>
        <p className={lastError ? 'au-last is-error' : 'au-last'}>{last}</p>
        {lastError && lastDetail && <p className="au-said"><bdi>{t('automations.list.said', { detail: lastDetail })}</bdi></p>}
      </div>
      {deleting
        ? <div className="au-actions" role="group" aria-label={t('automations.list.deleteText')}>
          <p className="au-item__ask">{t('automations.list.deleteText')}</p>
          <button type="button" className="cv-btn cv-btn--small cv-btn--danger" disabled={busy} onClick={() => onAction('delete', item)}>{t('mappings.delete')}</button>
          <button type="button" className="cv-btn cv-btn--small" autoFocus onClick={() => setDeleting(false)}>{t('apiTester.cancel')}</button>
        </div>
        : <div className="au-actions">
          <button type="button" className="cv-btn cv-btn--small" disabled={busy || running || !confirmed || !available}
            aria-label={t('automations.list.runNamed', { name })} onClick={() => onAction('run', item)}>{t('automations.list.run')}</button>
          <button type="button" className="cv-btn cv-btn--small" disabled={busy || (!active && !available)}
            aria-label={t(active ? 'automations.list.pauseNamed' : 'automations.list.resumeNamed', { name })}
            onClick={() => onAction(active ? 'pause' : 'resume', item)}>{t(active ? 'automations.list.pause' : 'automations.list.resume')}</button>
          <button type="button" className="cv-btn cv-btn--small" disabled={busy || !available}
            aria-label={t('automations.list.editNamed', { name })} onClick={() => onEdit(item)}>{t('automations.list.edit')}</button>
          <button type="button" className="cv-btn cv-btn--small" disabled={busy}
            aria-label={t('mappings.deleteNamed', { name })} onClick={() => setDeleting(true)}>{t('mappings.delete')}</button>
        </div>}
    </li>
  )
}

export default AutomationItem
