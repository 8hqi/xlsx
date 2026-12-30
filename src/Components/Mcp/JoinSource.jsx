"use client";

import React, { useId, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { fileRows } from '../../utils/joinSources'
import { openFile } from '../../utils/pickFile'
import { readTableFile } from '../../utils/tableFile'
import Connection from './Connection'
import { FILE_ACCEPT, useFileInput } from './Destination'
import JoinReader from './JoinReader'
import { useMcpServer } from './useMcpServer'

const KINDS = ['same', 'other', 'file']

const OtherServer = ({ onRead }) => {
  const mcp = useMcpServer({ storageKey: 'mcpJoin', onDrop: () => onRead(null) })
  return (
    <>
      <Connection mcp={mcp} />
      {mcp.server && <JoinReader key={mcp.server.url} mcp={mcp} onRead={onRead} />}
    </>
  )
}

let opened = 0

const JoinFile = ({ disabled, onRead }) => {
  const { t } = useTranslation()
  const [file, setFile] = useState(null) // { name, bytes, info, count }
  const [error, setError] = useState(null)
  const [input, ask] = useFileInput()

  const read = ({ name, bytes }, sheet) => {
    try {
      const info = readTableFile(name, bytes, { sheet })
      const items = fileRows(info)
      setFile({ name, bytes, info, count: items.length })
      onRead(items.length ? { id: `f${++opened}`, name: name.replace(/\.[^.]+$/, ''), items } : null)
    } catch (e) {
      // the sheets stay on screen when only one of them can't be read
      if (!sheet) setFile(null)
      onRead(null)
      setError(e.code ?? 'unreadable')
    }
  }
  const pick = async () => {
    setError(null)
    try {
      const picked = await openFile(FILE_ACCEPT, () => ask(FILE_ACCEPT))
      if (picked) read(picked)
    } catch (e) {
      setError(e.code ?? 'unreadable')
    }
  }

  return (
    <>
      {input}
      <div className="mc-pick">
        {file && <p className="mc-chosen"><bdi dir="ltr">{file.name}</bdi><span>{t('converter.file.rows', { count: file.count })}</span></p>}
        <button type="button" className={`cv-btn${file ? '' : ' cv-btn--primary'}`} disabled={disabled} onClick={pick}>{t(file ? 'mcp.dest.other' : 'mcp.dest.pick.file')}</button>
      </div>
      {file?.info.sheets?.length > 1 && (
        <div className="ax-fields mc-fields jn-narrow">
          <label className="at-field">
            <span>{t('mcp.dest.sheet')}</span>
            <select className="cv-select" value={file.info.sheet} disabled={disabled} onChange={(e) => { setError(null); read(file, e.target.value) }}>
              {file.info.sheets.map((s) => <option key={s} value={s}>{s}</option>)}
            </select>
          </label>
        </div>
      )}
      {error && <p className="cv-banner cv-banner--error" role="alert">{t(`mcp.write.errors.${error}`)}</p>}
      {file?.count === 0 && !error && <p className="cv-banner" role="alert">{t('mcp.join.noRows')}</p>}
    </>
  )
}

/** Chooses and reads the second source. onRead({ id, name, items } | null): a new id is another source, the same id more rows of it. */
const JoinSource = ({ mcp, disabled, onRead }) => {
  const { t } = useTranslation()
  const id = useId()
  const [kind, setKind] = useState('same')
  return (
    <>
      <div className="db-seg mc-kinds" role="radiogroup" aria-label={t('mcp.join.where')}>
        {KINDS.map((k) => (
          <label key={k} className={kind === k ? 'is-on' : undefined}>
            <input type="radio" name={`${id}-kind`} checked={kind === k} disabled={disabled} onChange={() => { setKind(k); onRead(null) }} />
            <strong>{t(`mcp.join.from.${k}`)}</strong>
            <span>{t(`mcp.join.from.${k}Hint`, { name: mcp.server.name })}</span>
          </label>
        ))}
      </div>
      {kind === 'same' && <JoinReader mcp={mcp} apart onRead={onRead} />}
      {kind === 'other' && <OtherServer onRead={onRead} />}
      {kind === 'file' && <JoinFile disabled={disabled} onRead={onRead} />}
    </>
  )
}

export default JoinSource
