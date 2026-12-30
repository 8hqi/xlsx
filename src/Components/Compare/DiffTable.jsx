"use client";

import React, { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { pairColumns } from '../../utils/compare'
import { isBlank } from '../../utils/table'

const PAGE = 100

const Value = ({ value }) => {
  const { t } = useTranslation()
  return isBlank(value) ? <i className="cmp-empty">{t('compare.table.empty')}</i> : <span dir="auto">{String(value)}</span>
}

const Change = ({ before, after }) => {
  const { t } = useTranslation()
  return (
    <>
      <del><span className="visually-hidden">{t('compare.table.old')} </span><Value value={before} /></del>
      {' '}
      <ins><span className="visually-hidden">{t('compare.table.new')} </span><Value value={after} /></ins>
    </>
  )
}

/**
 * The rows of one kind ("added", "removed" or "changed"), 100 at a time.
 * keys: names in after. The rows with a repeated or empty key are flagged in a first column.
 */
const DiffTable = ({ kind, result, before, after, keys }) => {
  const { t } = useTranslation()
  const [page, setPage] = useState(0)
  const [compact, setCompact] = useState(true)
  const table = kind === 'removed' ? before : after
  const list = result[kind]

  const oldIndex = useMemo(() => new Map(pairColumns(before, after).shared.map((p) => [p.after, p.before])), [before, after])

  // the key first; for the changed rows, then the columns that hold a change
  const { columns, hidden } = useMemo(() => {
    const names = new Set(keys)
    const keyAt = after.columns.map((_, i) => i).filter((i) => names.has(after.columns[i].name))
    const first = kind === 'removed' ? keyAt.map((i) => oldIndex.get(i)) : keyAt
    const isKey = new Set(first)
    let others = table.columns.map((_, i) => i).filter((i) => !isKey.has(i))
    const total = others.length
    if (kind === 'changed' && compact) {
      const touched = new Set()
      for (const c of result.changed) for (const i of c.cells) touched.add(i)
      others = others.filter((i) => touched.has(i))
    }
    return { columns: [...first, ...others], hidden: total - others.length }
  }, [kind, table, after, keys, oldIndex, compact, result])

  const flags = useMemo(() => {
    const set = (side) => ({ duplicate: new Set(result.duplicates[side]), blank: new Set(result.blankKeys[side]) })
    return { before: set('before'), after: set('after') }
  }, [result])

  const flagOf = (item) => {
    const rows = kind === 'changed' ? [['before', item.before], ['after', item.after]] : [[kind === 'removed' ? 'before' : 'after', item]]
    if (rows.some(([side, r]) => flags[side].blank.has(r))) return t('compare.table.blankKey')
    if (rows.some(([side, r]) => flags[side].duplicate.has(r))) return t('compare.table.duplicateKey')
    return null
  }

  if (list.length === 0) {
    return (
      <p className="cmp-none">
        {kind === 'added' ? t('compare.table.noneAdded') : kind === 'removed' ? t('compare.table.noneRemoved') : t('compare.table.noneChanged')}
      </p>
    )
  }

  const last = Math.ceil(list.length / PAGE) - 1
  const at = Math.min(page, last)
  const shown = list.slice(at * PAGE, (at + 1) * PAGE)
  const flagged = shown.map(flagOf)
  const hasFlags = flagged.some(Boolean)
  const keyCount = keys.length

  return (
    <>
      {kind === 'changed' && (hidden > 0 || !compact) && (
        <label className="cmp-option cmp-compact">
          <input type="checkbox" className="cv-check" checked={compact} onChange={(e) => setCompact(e.target.checked)} />
          <span>{t('compare.table.compact')}</span>
        </label>
      )}
      {/* focusable: a wide table scrolls with the keyboard too */}
      <div className="cmp-scroll" tabIndex={0} role="group" aria-label={t('compare.table.label')}>
        <table className="cmp-table">
          <thead>
            <tr>
              {hasFlags && <th scope="col">{t('compare.table.check')}</th>}
              {columns.map((i, n) => <th key={i} scope="col" className={n < keyCount ? 'is-key' : undefined}><span dir="auto">{table.columns[i].name}</span></th>)}
            </tr>
          </thead>
          <tbody>
            {shown.map((item, n) => {
              const row = table.rows[kind === 'changed' ? item.after : item]
              const cells = kind === 'changed' ? new Set(item.cells) : null
              return (
                <tr key={kind === 'changed' ? item.after : item}>
                  {hasFlags && <td>{flagged[n] && <span className="cmp-flag">{flagged[n]}</span>}</td>}
                  {columns.map((i) => (
                    <td key={i} className={cells?.has(i) ? 'is-changed' : undefined}>
                      {cells?.has(i)
                        ? <Change before={before.rows[item.before][oldIndex.get(i)]} after={row[i]} />
                        : <Value value={row[i]} />}
                    </td>
                  ))}
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
      {last > 0 && (
        <div className="cmp-pager">
          <button type="button" className="cv-btn cv-btn--small" disabled={at === 0} onClick={() => setPage(at - 1)}>
            {t('compare.table.previous')}
          </button>
          <span role="status">
            {t('compare.table.range', { from: at * PAGE + 1, to: at * PAGE + shown.length, total: list.length })}
          </span>
          <button type="button" className="cv-btn cv-btn--small" disabled={at === last} onClick={() => setPage(at + 1)}>
            {t('compare.table.next')}
          </button>
        </div>
      )}
    </>
  )
}

export default DiffTable
