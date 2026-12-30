"use client";

import React from 'react'
import { useTranslation } from 'react-i18next'
import { SignInLink } from '../SignedIn'

// problems of a reply (fetchPages.js); the others mean there was no reply and have their texts in apiTester.failure
const REPLY_CODES = ['redirect', 'truncated', 'notJson', 'noList', 'otherOrigin', 'badNextUrl', 'badCursor']
const SENDING_CODES = [
  'network', 'timeout', 'privateAddress', 'dnsFailed', 'unreachable', 'invalidUrl', 'invalidRequest', 'requestTooLarge', 'unauthorized', 'tooManyRequests',
]

const statusKey = (status) => {
  if (status === 401 || status === 403) return 'denied'
  if (status === 404) return 'notFound'
  if (status === 429) return 'tooMany'
  return status >= 500 ? 'server' : 'status'
}

const Failure = ({ error, host, children }) => {
  const { t } = useTranslation()
  const { code, status } = error
  const base = code === 'status'
    ? `apiToExcel.failure.${statusKey(status)}`
    : REPLY_CODES.includes(code)
      ? `apiToExcel.failure.${code}`
      : `apiTester.failure.${SENDING_CODES.includes(code) ? code : 'network'}`
  return (
    <div className="cv-banner cv-banner--error ax-failure" role="alert">
      <p className="ax-failure__title">{t(`${base}.title`, { host, status })}</p>
      <p>{t(`${base}.text`, { host, status })}</p>
      {error.retryAfter > 0 && <p>{t('apiToExcel.failure.retryAfter', { minutes: Math.ceil(error.retryAfter / 60_000) })}</p>}
      {code === 'unauthorized' && <SignInLink className="cv-btn cv-btn--primary" />}
      {children}
    </div>
  )
}

export default Failure
