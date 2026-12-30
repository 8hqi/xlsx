"use client";

import React, { useId } from 'react'
import { useTranslation } from 'react-i18next'
import { newRowId } from '../../utils/http'
import { CloseIcon } from '../Converter/icons'

/** Headers and authentication of the requests. The caller keeps them in memory only. */
const Credentials = ({ rows, setRows, auth, setAuth, disabled }) => {
  const { t } = useTranslation()
  const id = useId()
  const setRow = (rowId, patch) => setRows(rows.map((r) => (r.id === rowId ? { ...r, ...patch } : r)))
  const set = (patch) => setAuth({ ...auth, ...patch })

  return (
    <details className="cv-panel ax-options">
      <summary className="ax-options__head">{t('apiToExcel.options')}</summary>
      <fieldset className="ax-options__body" disabled={disabled}>
        <legend className="visually-hidden">{t('apiToExcel.options')}</legend>
        <fieldset className="at-choice">
          <legend className="at-choice__legend">{t('apiTester.auth.type')}</legend>
          {['none', 'bearer', 'basic'].map((type) => (
            <label key={type} className="at-choice__item">
              <input type="radio" name={`${id}-auth`} checked={auth.type === type} onChange={() => set({ type })} />
              {t(`apiTester.auth.${type}`)}
            </label>
          ))}
        </fieldset>
        {auth.type === 'bearer' && (
          <label className="at-field">
            <span>{t('apiTester.auth.token')}</span>
            <input className="cv-input cv-input--key" type="password" value={auth.token} dir="ltr" spellCheck="false" autoComplete="off"
              onChange={(e) => set({ token: e.target.value })} />
          </label>
        )}
        {auth.type === 'basic' && (
          <div className="at-auth__pair">
            <label className="at-field">
              <span>{t('apiTester.auth.user')}</span>
              <input className="cv-input" value={auth.user} dir="ltr" autoComplete="off" onChange={(e) => set({ user: e.target.value })} />
            </label>
            <label className="at-field">
              <span>{t('apiTester.auth.password')}</span>
              <input className="cv-input" type="password" value={auth.password} dir="ltr" autoComplete="new-password"
                onChange={(e) => set({ password: e.target.value })} />
            </label>
          </div>
        )}

        <fieldset className="ax-headers">
          <legend className="at-choice__legend">{t('apiToExcel.headers')}</legend>
          {rows.map((row) => (
            <div key={row.id} className="ax-headers__row">
              <input type="checkbox" className="cv-check" checked={row.on}
                aria-label={t('apiTester.headers.sendHeader', { name: row.key || '…' })}
                onChange={(e) => setRow(row.id, { on: e.target.checked })} />
              <input className="cv-input cv-input--key" value={row.key} dir="ltr" spellCheck="false" autoComplete="off"
                placeholder="X-Api-Key" aria-label={t('apiTester.headers.name')}
                onChange={(e) => setRow(row.id, { key: e.target.value })} />
              <input className="cv-input cv-input--key" value={row.value} dir="ltr" spellCheck="false" autoComplete="off"
                aria-label={t('apiTester.headers.valueOf', { name: row.key || '…' })}
                onChange={(e) => setRow(row.id, { value: e.target.value })} />
              <button type="button" className="cv-icon-btn" title={t('apiTester.headers.remove', { name: row.key || '…' })}
                aria-label={t('apiTester.headers.remove', { name: row.key || '…' })} onClick={() => setRows(rows.filter((r) => r.id !== row.id))}>
                <CloseIcon />
              </button>
            </div>
          ))}
          <button type="button" className="cv-btn cv-btn--small" onClick={() => setRows([...rows, { id: newRowId(), on: true, key: '', value: '' }])}>
            {t('apiTester.headers.add')}
          </button>
        </fieldset>
        <p className="ax-note">{t('apiToExcel.optionsNote')}</p>
      </fieldset>
    </details>
  )
}

export default Credentials
