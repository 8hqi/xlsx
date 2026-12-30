"use client";

import React from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useTranslation } from 'react-i18next'
import LanguageSwitcher from './LanguageSwitcher'
import { BrandMark } from './Mascot'
import { SignInLink } from './SignedIn'
import './Navbar.css'

const LINKS = [
  ['/', 'nav.home'],
  ['/excel-to-json', 'nav.excelToJson'],
  ['/json-structure', 'nav.jsonStructure'],
  ['/test-api', 'nav.testApi'],
  ['/visualizer', 'nav.visualizer'],
  ['/support', 'nav.contactUs'],
]

// app pages drawn on the periwinkle field (field.css)
const FIELD_PAGES = ['/excel-to-json', '/json-structure', '/test-api', '/visualizer', '/account']

const Navbar = ({ username, onField: field = false }) => {
  const { t } = useTranslation()
  const pathname = usePathname()
  const onField = field || FIELD_PAGES.includes(pathname)

  const logOut = async (e) => {
    e.preventDefault()
    await fetch("/api/auth/logout", { method: "POST" }).catch(() => {})
    window.location.href = "/login"
  }

  return (
    <header className={`app-nav${onField ? ' app-nav--field' : ''}`}>
      <Link href='/' className='app-nav__logo'><BrandMark />{t('nav.logo')}</Link>

      <nav className='app-nav__links' aria-label={t('nav.home')}>
        {LINKS.map(([href, key]) => (
          <Link key={href} href={href} aria-current={pathname === href ? 'page' : undefined}>{t(key)}</Link>
        ))}
      </nav>

      <div className='app-nav__account'>
        <LanguageSwitcher />
        {username ? (
          <>
            <Link href='/account' className='app-nav__account-link' aria-current={pathname === '/account' ? 'page' : undefined}
              title={t('nav.account')}>
              <span className='app-nav__avatar' aria-hidden='true'>{username.trim().charAt(0).toUpperCase()}</span>
              <span className='app-nav__username'>{username}</span>
            </Link>
            <a href='/login' className='app-nav__logout' onClick={logOut}>{t('nav.logout')}</a>
          </>
        ) : <SignInLink className='app-nav__logout' />}
      </div>
    </header>
  )
}

export default Navbar
