"use client";

import React, { useEffect, useState } from 'react'
import Link from 'next/link'
import { Trans, useTranslation } from 'react-i18next'
import Mascot from './Mascot'
import { useScene } from './scene3d/useScene'
import './scene3d/scene.css'
import './field.css'
import './not-found.css'

const readable = (path) => {
  try { return decodeURI(path) } catch { return path }
}

const NotFound = () => {
  const { t } = useTranslation()
  // only the browser knows the address: the server renders this page for any of them
  const [path, setPath] = useState('')
  useEffect(() => setPath(readable(window.location.pathname)), [])

  const { boxRef, canvasRef, state, mounted } = useScene(async (options) => {
    const { createMissingSheet } = await import('./scene3d/missingSheet')
    return createMissingSheet(options)
  })

  return (
    <main className='field nf'>
      <div className='nf__body'>
        <h1 className='field-title'>{t('notFound')}</h1>
        <p className='field-text'>
          {path
            ? <Trans t={t} i18nKey="notFoundText" values={{ path }} shouldUnescape components={{ path: <bdi className='nf__path' dir='ltr' /> }} />
            : t('notFoundHint')}
          {path && <> {t('notFoundHint')}</>}
        </p>
        <div className='field-actions'>
          <Link className='field-btn' href='/'>{t('notFoundHome')}</Link>
          <Link className='field-btn field-btn--light' href='/support'>{t('notFoundReport')}</Link>
        </div>
      </div>
      <div className='nf__stage'>
        <div className='scene3d' ref={boxRef} aria-hidden='true'>
          {mounted
            ? <canvas ref={canvasRef} className={`scene3d__canvas${state === 'ready' ? ' is-ready' : ''}`} />
            : <Mascot pose='error' motion='none' className='scene3d__fallback' />}
        </div>
      </div>
    </main>
  )
}

export default NotFound
