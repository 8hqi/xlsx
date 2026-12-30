"use client";

import React from 'react'
import { useTranslation } from 'react-i18next'
import { SignInLink } from '../SignedIn'

export const MCP_CODES = [
  'forbidden', 'status', 'notMcp', 'version', 'sessionHidden', 'rpc', 'toolError', 'inputRequired', 'truncated', 'noData', 'lost',
  'noOauth', 'noPkce', 'wrongResource', 'wrongIssuer', 'foreignSignIn', 'unsafe', 'wrongState', 'denied', 'tokenRefused',
]
// no reply at all: the texts are those of the API tester
const SENDING_CODES = ['network', 'timeout', 'privateAddress', 'dnsFailed', 'unreachable', 'invalidUrl', 'invalidRequest', 'requestTooLarge', 'unauthorized', 'tooManyRequests']

/** What went wrong with the server, and what to do. What the server wrote itself is shown as its own words. */
const Failure = ({ error, host, children }) => {
  const { t } = useTranslation()
  const { code, status, message, text } = error
  const base = MCP_CODES.includes(code) ? `mcp.failure.${code}` : `apiTester.failure.${SENDING_CODES.includes(code) ? code : 'network'}`
  // an Error is given its code as its message when the server said nothing
  const words = text || (message && message !== code ? message : '')
  return (
    <div className="cv-banner cv-banner--error ax-failure" role="alert">
      <p className="ax-failure__title">{t(`${base}.title`, { host, status })}</p>
      <p>{t(`${base}.text`, { host, status })}</p>
      {words && <pre className="mc-words" dir="auto" tabIndex={0}>{words.slice(0, 4000)}</pre>}
      {code === 'unauthorized' && <SignInLink className="cv-btn cv-btn--primary" />}
      {children}
    </div>
  )
}

export default Failure
