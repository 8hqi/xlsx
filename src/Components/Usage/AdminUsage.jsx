"use client";

import React from 'react'
import Link from 'next/link'
import { useTranslation } from 'react-i18next'
import '../Converter/converter.css'
import '../field.css'
import '../field-app.css'
import '../Blog/blog.css'
import './usage.css'

const KINDS = ['input', 'cacheRead', 'cacheWrite', 'output']

const Table = ({ title, heads, rows }) => (
  <section className="cv-panel us-panel" aria-label={title}>
    <h2>{title}</h2>
    <div className="us-scroll" tabIndex={0} role="group" aria-label={title}>
      <table className="us-table">
        <thead><tr>{heads.map((head) => <th key={head} scope="col">{head}</th>)}</tr></thead>
        <tbody>{rows.map(({ key, cells }) => <tr key={key}>{cells.map((cell, i) => (i ? <td key={i}>{cell}</td> : <th key={i} scope="row">{cell}</th>))}</tr>)}</tbody>
      </table>
    </div>
  </section>
)

/** What the chat of /mcp cost the site in a month. */
const AdminUsage = ({ month, previous, next, usage }) => {
  const { t, i18n } = useTranslation()
  const lang = i18n.resolvedLanguage
  const { total, unpriced, days, users, pricesReadAt } = usage
  const count = (n) => n.toLocaleString(lang)
  // an answer may cost less than a cent
  const money = (n) => (n === null ? t('aiUsage.unknown') : <bdi>{n.toLocaleString(lang, { style: 'currency', currency: 'USD', maximumFractionDigits: n !== 0 && n < 1 ? 6 : 2 })}</bdi>)
  const date = (day, options) => new Date(`${day}T00:00:00Z`).toLocaleDateString(lang, { ...options, timeZone: 'UTC' })
  const kinds = KINDS.map((k) => t(`aiUsage.${k}`))
  const tokens = (row) => KINDS.map((k) => count(row[k]))

  return (
    <main className="field cv cv--field bl">
      <header className="bl-head">
        <h1 className="field-title bl-title">{t('aiUsage.title')}</h1>
        <p>{t('aiUsage.month', { month: date(`${month}-01`, { month: 'long', year: 'numeric' }) })}</p>
      </header>
      <dl className="cv-panel us-total">
        <div><dt>{t('aiUsage.total')}</dt><dd>{money(total.answers ? total.cost : 0)}</dd></div>
        <div><dt>{t('aiUsage.answers')}</dt><dd>{count(total.answers)}</dd></div>
        <div><dt>{t('aiUsage.tokens')}</dt><dd>{count(KINDS.reduce((sum, k) => sum + total[k], 0))}</dd></div>
      </dl>
      {unpriced > 0 && <p className="cv-banner cv-banner--error" role="status">{t('aiUsage.unpriced', { n: count(unpriced) })}</p>}
      {total.answers === 0
        ? <p className="cv-panel cv-empty-note">{t('aiUsage.none')}</p>
        : <>
          <Table title={t('aiUsage.byDay')}
            heads={[t('aiUsage.day'), t('aiUsage.model'), t('aiUsage.answers'), ...kinds, t('aiUsage.priceInput'), t('aiUsage.priceOutput'), t('aiUsage.cost')]}
            rows={days.map((d) => ({
              key: [d.day, d.model, d.priceInput, d.priceOutput].join(),
              cells: [date(d.day, { day: 'numeric', month: 'short' }), <bdi key="model">{d.model}</bdi>, count(d.answers), ...tokens(d), money(d.priceInput), money(d.priceOutput), money(d.cost)],
            }))} />
          <Table title={t('aiUsage.byUser')}
            heads={[t('aiUsage.user'), t('aiUsage.answers'), ...kinds, t('aiUsage.cost')]}
            rows={users.map((u) => ({
              key: u.user?.id ?? 0,
              cells: [u.user ? <bdi key="user" title={u.user.email}>{u.user.username}</bdi> : t('aiUsage.deleted'), count(u.answers), ...tokens(u), money(u.cost)],
            }))} />
        </>}
      <p className="us-note" suppressHydrationWarning>
        {t('aiUsage.note')} {pricesReadAt ? t('aiUsage.readAt', { date: new Date(pricesReadAt).toLocaleString(lang, { dateStyle: 'medium', timeStyle: 'short' }) }) : t('aiUsage.never')}
      </p>
      <p className="field-actions">
        <Link className="field-btn field-btn--light" href={`/admin/usage?month=${previous}`}>{t('aiUsage.previous')}</Link>
        {next && <Link className="field-btn field-btn--light" href={`/admin/usage?month=${next}`}>{t('aiUsage.next')}</Link>}
      </p>
    </main>
  )
}

export default AdminUsage
