"use client";

import { useEffect } from 'react'

/** Asks before leaving the page, by the browser or by a link of the site, while `active`. */
export function useLeaveWarning(active, text) {
  useEffect(() => {
    if (!active) return
    const warn = (e) => { e.preventDefault(); e.returnValue = '' }
    const onClick = (e) => {
      const link = e.target.closest?.('a[href]')
      if (!link || link.target === '_blank' || link.hasAttribute('download') || e.ctrlKey || e.metaKey || e.shiftKey || e.button !== 0) return
      if (link.origin !== window.location.origin || link.pathname === window.location.pathname) return
      if (!window.confirm(text)) { e.preventDefault(); e.stopPropagation() }
    }
    window.addEventListener('beforeunload', warn)
    document.addEventListener('click', onClick, true)
    return () => {
      window.removeEventListener('beforeunload', warn)
      document.removeEventListener('click', onClick, true)
    }
  }, [active, text])
}
