"use client";

import React, { useId, useState } from 'react'
import { useTranslation } from 'react-i18next'
import StackMode from './StackMode'
import MatchMode from './MatchMode'
import '../Converter/converter.css'
import '../field.css'
import '../field-app.css'
import './combine.css'

// a file dropped beside a drop zone would replace the page, and the work with it
const ignoreDrop = (e) => e.preventDefault()

const Combine = () => {
  const { t } = useTranslation()
  const id = useId()
  const [mode, setMode] = useState('stack')
  const modes = [
    ['stack', t('combine.modes.stack'), t('combine.modes.stackHint')],
    ['match', t('combine.modes.match'), t('combine.modes.matchHint')],
  ]

  return (
    <main className="field cv cv--field cb" onDragOver={ignoreDrop} onDrop={ignoreDrop}>
      <header className="cb-intro">
        <h1 className="field-title cb-intro__title">{t('combine.title')}</h1>
        <p className="field-text">{t('combine.text')}</p>
      </header>

      <fieldset className="cb-modes">
        <legend className="visually-hidden">{t('combine.modes.legend')}</legend>
        {modes.map(([value, label, hint]) => (
          <label key={value} className={`cb-mode${mode === value ? ' is-on' : ''}`}>
            <input type="radio" name={`${id}-mode`} value={value} checked={mode === value} onChange={() => setMode(value)} />
            <span className="cb-mode__text">
              <strong>{label}</strong>
              <span>{hint}</span>
            </span>
          </label>
        ))}
      </fieldset>

      {/* both stay mounted: the files of a mode are still there after a look at the other one */}
      <div hidden={mode !== 'stack'}><StackMode /></div>
      <div hidden={mode !== 'match'}><MatchMode /></div>
    </main>
  )
}

export default Combine
