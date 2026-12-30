import React, { useId, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { highlightJson } from '../JsonCode'

const ITEMS = 5 // in the JSON view

/** The first rows of the file, as a table or as JSON. */
const Preview = ({ items, table, total, lists }) => {
  const { t, i18n } = useTranslation()
  const id = useId()
  const [view, setView] = useState('table')
  const shown = view === 'json' ? Math.min(ITEMS, items.length) : items.length

  return (
    <>
      <div className="fd-views">
        <fieldset>
          <legend className="visually-hidden">{t('fakeData.result.view')}</legend>
          {[['table', 'Excel / CSV'], ['json', 'JSON']].map(([value, label]) => (
            <label key={value} className={view === value ? 'is-on' : undefined}>
              <input type="radio" name={`${id}-view`} checked={view === value} onChange={() => setView(value)} />
              {label}
            </label>
          ))}
        </fieldset>
        <span className="fd-muted">{t('fakeData.result.shown', { shown, total: total.toLocaleString(i18n.resolvedLanguage) })}</span>
      </div>
      {view === 'json'
        ? <pre className="fd-json" dir="ltr" tabIndex={0} role="region" aria-label={t('fakeData.result.view')}>{highlightJson(JSON.stringify(items.slice(0, ITEMS), null, 2))}</pre>
        : <>
          {lists && <p className="fd-help">{t('fakeData.result.listRows')}</p>}
          <div className="cv-sheet__scroll fd-table" dir="ltr" tabIndex={0} role="region" aria-label={t('fakeData.result.view')}>
            <table className="cv-sheet__table">
              <thead>
                <tr>
                  <th className="cv-sheet__rownum" aria-hidden="true" />
                  {table.columns.map((c) => <th key={c.letter} scope="col" className="cv-sheet__head" dir="auto">{c.name}</th>)}
                </tr>
              </thead>
              <tbody>
                {table.rows.map((row, r) => (
                  <tr key={r}>
                    <th className="cv-sheet__rownum" scope="row">{r + 2}</th>
                    {row.map((v, c) => <td key={c} dir="auto" className={typeof v === 'number' ? 'is-num' : undefined}>{v === null ? '' : String(v)}</td>)}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>}
    </>
  )
}

export default Preview
