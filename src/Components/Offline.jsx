"use client";

import React from 'react'
import { useTranslation } from 'react-i18next'
import Mascot from './Mascot'
import './field.css'
import './not-found.css'

const Offline = () => {
  const { t } = useTranslation()
  return (
    <main className='field nf'>
      <div className='nf__body'>
        <h1 className='field-title'>{t('pwa.offline.title')}</h1>
        <p className='field-text'>{t('pwa.offline.text')}</p>
        <div className='field-actions'>
          {/* plain links: the address shown may be the one of the page that could not be loaded */}
          <a className='field-btn' href='/excel-to-json'>{t('nav.excelToJson')}</a>
          <a className='field-btn field-btn--light' href='/combine'>{t('nav.combine')}</a>
        </div>
      </div>
      <div className='nf__stage'><Mascot pose='empty' motion='none' className='scene3d__fallback' /></div>
    </main>
  )
}

export default Offline
