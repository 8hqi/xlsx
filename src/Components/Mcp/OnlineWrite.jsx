"use client";

import React, { useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { buildTables } from '../../utils/dbMapping'
import { sheetUrl, tabName, toCells } from '../../utils/mcp/googleSheets'
import { PG_MAX_BYTES, PG_MAX_ROWS } from '../../utils/mcp/postgres'
import { GoogleWait, useGoogleSignIn } from './GoogleSheet'
import { OnlineError } from './OnlineError'
import { askPostgres } from './Postgres'

const failure = (code) => Object.assign(new Error(code), { code })

/** Writes in a spreadsheet. job is kept between two tries, so that a stopped writing goes on where it was. */
async function writeSheet({ online, table, items, job, onProgress }) {
  const { client } = online.session
  if (!job.cells) Object.assign(job, toCells(buildTables(items, { tables: [table] })[0].rows), { columns: table.columns.map((c) => c.name) })
  if (!job.id && online.isNew) {
    try {
      Object.assign(job, await client.create(online.name.trim() || table.name, tabName(table.name), job.columns.length))
    } catch (e) {
      throw e.code === 'unsure' ? failure('unsureCreate') : e
    }
  }
  job.id ??= online.spreadsheet
  job.tab ??= online.tab
  await client.write({ id: job.id, tab: job.tab, columns: job.columns, cells: job.cells, mode: online.mode, progress: job.progress, onProgress })
  // for a recipe saved after this (see savedDestination in replay.js)
  if (online.isNew) online.made = { spreadsheet: job.id, tab: job.tab, mode: 'replace' }
  return { added: job.cells.length, cut: job.cut, empty: job.empty, url: sheetUrl(job.id) }
}

async function writeTable({ online, table, items }) {
  const { rows } = buildTables(items, { tables: [table] })[0]
  if (rows.length > PG_MAX_ROWS) throw failure('tooManyRows')
  // a column without a source gets its default value
  const used = table.columns.map((c, i) => ({ ...c, i })).filter((c) => online.isNew || c.source.kind !== 'none')
  const body = JSON.stringify({
    connection: online.session.connection,
    schema: online.schema,
    name: online.isNew ? table.name : online.name,
    columns: used.map(({ name, type, key }) => ({ name, type, key })),
    rows: rows.map((row) => used.map((c) => row[c.i])),
    mode: online.mode,
    create: Boolean(online.isNew),
  })
  if (new Blob([body]).size > PG_MAX_BYTES) throw failure('tooLarge')
  try {
    return await askPostgres('write', body)
  } catch (e) {
    // the rows were sent, and no answer came back
    throw e.code === 'network' ? failure('unknown') : e
  }
}

/**
 * The button that writes to an online destination (a Google sheet, a PostgreSQL database), and what came of it.
 * kind, online: value.online of the destination { id, name, columns?, … }; table: the structure; items: the rows; problem: what is missing, or null.
 */
const OnlineWrite = ({ kind, online, table, items, problem, disabled }) => {
  const { t } = useTranslation()
  const google = useGoogleSignIn()
  const [writing, setWriting] = useState(false)
  const [written, setWritten] = useState(0)
  const [said, setSaid] = useState(null) // { about, done } | { about, error }
  const last = useRef(null)

  // what was said about other choices is not shown, and what was started for them is not continued
  const about = [items, table, online]
  const isSame = (other) => Boolean(other) && other.every((v, i) => v === about[i])
  const status = isSame(said?.about) ? said : null
  const isSheet = kind === 'google'
  const job = isSheet && isSame(last.current?.about) ? last.current : null
  const started = Boolean(status?.error && job && (job.progress.written > 0 || job.progress.doubt))
  const missing = !isSheet && !online.isNew
    ? online.columns.filter((c) => c.required && table.columns.find((x) => x.name === c.name)?.source.kind === 'none').map((c) => c.name)
    : []

  const write = async () => {
    setWriting(true)
    setWritten(0)
    setSaid(null)
    try {
      if (isSheet && !job) last.current = { about, progress: { written: 0 } }
      const done = isSheet
        ? await writeSheet({ online, table, items, job: last.current, onProgress: setWritten })
        : await writeTable({ online, table, items })
      setSaid({ about, done })
    } catch (e) {
      setSaid({ about, error: { code: e.code ?? 'failed', row: e.row, message: ['sql', 'login', 'google', 'timeout', 'tableBusy'].includes(e.code) ? e.message : '' } })
    } finally {
      setWriting(false)
    }
  }
  const signInAgain = async () => {
    const auth = await google.signIn()
    if (!auth) return
    online.session.auth = auth
    write()
  }

  const action = online.isNew ? (isSheet ? 'newFile' : 'create') : online.mode
  const names = isSheet ? { name: online.name.trim() || table.name, table: table.name } : { name: online.session.connection.database, table: table.name }
  const { done, error } = status ?? {}
  return (
    <>
      {missing.length > 0 && <p className="ax-note ax-note--warn">{t('mcp.write.missing', { columns: missing.join(', ') })}</p>}
      <div className="mc-actions">
        {/* once written, the same rows are not written again by a second click */}
        <button type="button" className="cv-btn cv-btn--primary" disabled={disabled || writing || google.busy || Boolean(problem) || Boolean(done)}
          onClick={error?.code === 'expired' ? signInAgain : write}>
          {error?.code === 'expired' ? t('mcp.online.google.signInWrite') : started && online.mode === 'append' ? t('mcp.online.google.continue') : t(`mcp.write.actions.${action}`, names)}
        </button>
      </div>
      <GoogleWait google={google} />
      <div role="status">
        {writing && <p>{t('mcp.write.writing')} {written > 0 && t('mcp.online.sent', { count: written })}</p>}
        {done && (
          <div className="cv-banner cv-banner--ok mc-done">
            <span>
              <strong>{t('mcp.write.done', { name: isSheet ? names.name : `${online.schema}.${table.name}` })}</strong>{' '}
              {!done.either && t(isSheet && online.mode === 'replace' ? 'mcp.online.sent' : 'mcp.write.added', { count: done.added })}
              {done.either > 0 && t('mcp.online.pg.either', { count: done.either })}
              {done.updated > 0 && <> {t('mcp.write.updated', { count: done.updated })}</>}
              {done.left > 0 && <> {t('mcp.write.left', { count: done.left })}</>}
              {done.cut > 0 && <> {t('mcp.online.google.cut', { count: done.cut })}</>}
              {done.empty > 0 && <> {t('mcp.online.google.empty', { count: done.empty })}</>}
            </span>
            {done.url && <a className="cv-btn cv-btn--small" href={done.url} target="_blank" rel="noreferrer">{t('mcp.online.google.open')}</a>}
          </div>
        )}
      </div>
      <OnlineError error={error}>
        {job && error && (started
          ? <p>{t(online.mode === 'replace' ? 'mcp.online.google.halfReplaced' : 'mcp.online.google.half', { count: job.progress.written, total: job.cells.length })}</p>
          : job.id && online.isNew && <p>{t('mcp.online.google.madeEmpty')}</p>)}
        {job?.id && <p><a href={sheetUrl(job.id)} target="_blank" rel="noreferrer">{t('mcp.online.google.open')}</a></p>}
      </OnlineError>
    </>
  )
}

export default OnlineWrite
