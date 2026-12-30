"use client";

import React, { createContext, useContext } from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useTranslation } from 'react-i18next'

// Whether the visitor of a tool page is signed in (set by the layout of the tools)
const SignedInContext = createContext(false)

export const SignedInProvider = ({ value, children }) => (
  <SignedInContext.Provider value={value}>{children}</SignedInContext.Provider>
)

export const useSignedIn = () => useContext(SignedInContext)

/** Sign in link that comes back to the current page. */
export const SignInLink = ({ children, ...props }) => {
  const { t } = useTranslation()
  const pathname = usePathname()
  return <Link href={`/login?sign-in&next=${encodeURIComponent(pathname)}`} {...props}>{children ?? t('nav.signIn')}</Link>
}
