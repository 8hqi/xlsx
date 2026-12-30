"use client";

import React, { useEffect, useState, useSyncExternalStore } from 'react'
import { useTranslation } from 'react-i18next'
import { getInstall, install, subscribeInstall } from '../utils/pwa'

/**
 * "Install the app", in the menu of the header. Shown only where it can work: when the browser offers it
 * (Chrome, Edge, Android), or on iPhone and iPad, where it is explained because only the user can do it.
 */
const InstallApp = () => {
  const { t } = useTranslation()
  const how = useSyncExternalStore(subscribeInstall, getInstall, () => null)
  const [help, setHelp] = useState(false)
  useEffect(() => { setHelp(false) }, [how])
  if (!how) return null
  return (
    <div className='app-nav__install'>
      <button type='button' aria-expanded={how === 'ios' ? help : undefined}
        onClick={() => (how === 'ios' ? setHelp(!help) : install())}>
        {t('pwa.install')}
      </button>
      {help && <p role='status'>{t('pwa.ios')}</p>}
    </div>
  )
}

export default InstallApp
