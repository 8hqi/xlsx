"use client";

import React, { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import Names from './Names'
import Result from './Result'
import { MATCH_SAMPLE } from './samples'
import { baseName } from '../Converter/Actions'
import TableSource, { sourceTable } from '../TableSource/TableSource'
import { lookupTables, suggestKeys } from '../../utils/combine'

const hasColumn = (table, name) => Boolean(table?.columns.some((c) => c.name === name))

const KeySelect = ({ label, table, value, onChange }) => {
  const { t } = useTranslation()
  return (
    <label className="cb-key">
      <span>{label}</span>
      <select className="cv-select" value={value} onChange={(e) => onChange(e.target.value)}>
        <option value="" disabled>{t('combine.match.chooseColumn')}</option>
        {table.columns.map((c) => <option key={c.letter} value={c.name}>{c.name}</option>)}
      </select>
    </label>
  )
}

const MatchMode = () => {
  const { t } = useTranslation()
  const [left, setLeft] = useState(null)
  const [right, setRight] = useState(null)
  // what the user chose; the suggestion is used for a key that is still null
  const [leftPick, setLeftPick] = useState(null)
  const [rightPick, setRightPick] = useState(null)
  const [columnPick, setColumnPick] = useState(null) // null: every column but the shared one
  const [keep, setKeep] = useState('all')
  const [ignoreCase, setIgnoreCase] = useState(true)

  const leftTable = useMemo(() => sourceTable(left), [left])
  const rightTable = useMemo(() => sourceTable(right), [right])
  const ready = Boolean(leftTable && rightTable)
  const suggestion = useMemo(() => (ready ? suggestKeys(leftTable, rightTable) : null), [ready, leftTable, rightTable])
  const leftKey = hasColumn(leftTable, leftPick) ? leftPick : suggestion?.leftKey ?? ''
  const rightKey = hasColumn(rightTable, rightPick) ? rightPick : suggestion?.rightKey ?? ''

  const columns = useMemo(() => {
    if (!rightTable) return []
    const names = rightTable.columns.map((c) => c.name)
    return columnPick ? names.filter((n) => columnPick.has(n)) : names.filter((n) => n !== rightKey)
  }, [rightTable, columnPick, rightKey])
  const ticked = useMemo(() => new Set(columns), [columns])

  const result = useMemo(
    () => (ready && leftKey && rightKey ? lookupTables(leftTable, rightTable, { leftKey, rightKey, columns, keep, ignoreCase }) : null),
    [ready, leftTable, rightTable, leftKey, rightKey, columns, keep, ignoreCase]
  )

  const changeLeft = (source) => { setLeft(source); setLeftPick(null) }
  const changeRight = (source) => { setRight(source); setRightPick(null); setColumnPick(null) }

  const toggle = (name) => {
    const next = new Set(ticked)
    if (!next.delete(name)) next.add(name)
    setColumnPick(next)
  }

  return (
    <div className="cb-work">
      <div className="cb-pair">
        <TableSource label={t('combine.match.left')} value={left} onChange={changeLeft} />
        <TableSource label={t('combine.match.right')} value={right} onChange={changeRight} />
      </div>
      {!left && !right && (
        <p>
          <button type="button" className="field-open__sample"
            onClick={() => { changeLeft(MATCH_SAMPLE.left); changeRight(MATCH_SAMPLE.right) }}>
            {t('converter.empty.sample')}
          </button>
        </p>
      )}

      {ready && (
        <section className="cv-panel cb-settings">
          <fieldset className="cb-group">
            <legend className="cb-group__title">{t('combine.match.keys')}</legend>
            <p className="cb-muted">{t('combine.match.keysHint')}</p>
            <div className="cb-keys">
              <KeySelect label={t('combine.match.leftKey')} table={leftTable} value={leftKey} onChange={setLeftPick} />
              <span className="cb-keys__equal" aria-hidden="true">=</span>
              <KeySelect label={t('combine.match.rightKey')} table={rightTable} value={rightKey} onChange={setRightPick} />
            </div>
          </fieldset>

          <fieldset className="cb-group">
            <legend className="cb-group__title">{t('combine.match.columns')}</legend>
            <div className="cb-group__links">
              <button type="button" className="cv-link" onClick={() => setColumnPick(new Set(rightTable.columns.map((c) => c.name)))}>{t('combine.match.all')}</button>
              <button type="button" className="cv-link" onClick={() => setColumnPick(new Set())}>{t('combine.match.none')}</button>
            </div>
            <div className="cb-columns">
              {rightTable.columns.map((c) => (
                <label key={c.letter} className="cb-check">
                  <input type="checkbox" className="cv-check" checked={ticked.has(c.name)} onChange={() => toggle(c.name)} />
                  <span dir="auto">{c.name}</span>
                </label>
              ))}
            </div>
          </fieldset>

          <fieldset className="cb-group">
            <legend className="cb-group__title">{t('combine.match.options')}</legend>
            <label className="cb-check">
              <input type="checkbox" className="cv-check" checked={keep === 'all'} onChange={(e) => setKeep(e.target.checked ? 'all' : 'matched')} />
              <span>{t('combine.match.keepAll')}</span>
            </label>
            <label className="cb-check">
              <input type="checkbox" className="cv-check" checked={ignoreCase} onChange={(e) => setIgnoreCase(e.target.checked)} />
              <span>{t('combine.match.ignoreCase')}</span>
            </label>
            <p className="cb-muted">{t('combine.match.rule')}</p>
          </fieldset>
        </section>
      )}

      {ready && !result && <p className="cv-banner" role="status">{t('combine.match.noKeys')}</p>}
      {result && (
        <Result table={result.table} name={`${baseName(left.fileName)}-combined`}>
          <MatchReport report={result.report} noColumns={columns.length === 0} />
        </Result>
      )}
    </div>
  )
}

const MatchReport = ({ report, noColumns }) => {
  const { t } = useTranslation()
  const { matched, unmatched, blankKeys, dropped, unmatchedKeys, duplicateKeys, unusedRight, renamed } = report
  return (
    <>
      {noColumns && <p className="cb-info">{t('combine.match.noColumns')}</p>}
      <div className="cb-lines" role="status">
        <p className={matched > 0 ? 'cb-ok' : 'cb-warn'}>{t('combine.match.matched', { count: matched })}</p>
        {unmatched > 0 && <p className="cb-warn">{t('combine.match.unmatched', { count: unmatched })} <Names names={unmatchedKeys} /></p>}
        {blankKeys > 0 && <p className="cb-warn">{t('combine.match.blankKeys', { count: blankKeys })}</p>}
        {dropped > 0 && <p className="cb-warn">{t('combine.match.dropped', { count: dropped })}</p>}
        {duplicateKeys.length > 0 && (
          <p className="cb-warn">
            {t('combine.match.duplicateKeys', { count: duplicateKeys.length })}{' '}
            <Names names={duplicateKeys.slice(0, 8).map(({ key, count }) => `${key} (${count})`)} total={duplicateKeys.length} />
          </p>
        )}
      </div>
      {unusedRight > 0 && <p className="cb-muted">{t('combine.match.unusedRight', { count: unusedRight })}</p>}
      {renamed.length > 0 && (
        <p className="cb-muted">{t('combine.match.renamed')} <Names names={renamed.map(({ from, to }) => `${from} → ${to}`)} /></p>
      )}
    </>
  )
}

export default MatchMode
