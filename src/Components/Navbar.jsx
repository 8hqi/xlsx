"use client";

import React, { useEffect, useRef } from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useTranslation } from 'react-i18next'
import LanguageSwitcher from './LanguageSwitcher'
import { BrandMark } from './Mascot'
import InstallApp from './InstallApp'
import { SignInLink } from './SignedIn'
import './Navbar.css'

const LINKS = [
  ['/', 'nav.home'],
  ['/excel-to-json', 'nav.excelToJson'],
  ['/json-structure', 'nav.jsonStructure'],
  ['/test-api', 'nav.testApi'],
  ['/fake-data', 'nav.fakeData'],
  ['/support', 'nav.contactUs'],
]

// in the "More tools" menu, after the main tools
const MORE = [
  ['/combine', 'nav.combine'],
  ['/compare', 'nav.compare'],
  ['/api-to-excel', 'nav.apiToExcel'],
  ['/mcp', 'nav.mcp'],
  ['/excel-to-mcp', 'nav.excelToMcp'],
  ['/mcp-server', 'nav.mcpServer'],
  ['/visualizer', 'nav.visualizer'],
  ['/blog', 'nav.blog'],
]

// app pages drawn on the periwinkle field (field.css)
const FIELD_PAGES = ['/excel-to-json', '/json-structure', '/test-api', '/visualizer', '/combine', '/compare', '/api-to-excel', '/mcp', '/excel-to-mcp', '/mcp-server', '/fake-data', '/account', '/automations']

// on narrow screens (Navbar.css) this menu holds the main links too, and is called "Menu"
const MoreTools = ({ pathname, children }) => {
  const { t } = useTranslation()
  const menu = useRef(null)

  // closed by a click elsewhere, by Escape, and once a page is chosen
  useEffect(() => {
    const close = (e) => {
      const el = menu.current
      if (!el?.open) return
      if (e.type === 'keydown') {
        if (e.key !== 'Escape') return
        el.open = false
        el.querySelector('summary').focus()
      } else if (!el.contains(e.target)) el.open = false
    }
    document.addEventListener('mousedown', close)
    document.addEventListener('keydown', close)
    return () => {
      document.removeEventListener('mousedown', close)
      document.removeEventListener('keydown', close)
    }
  }, [])
  useEffect(() => { if (menu.current) menu.current.open = false }, [pathname])

  return (
    <details className='app-nav__more' ref={menu}>
      <summary className={MORE.some(([href]) => href === pathname) ? 'is-current' : undefined}>
        <span className='app-nav__more-label'>{t('nav.more')}</span>
        <span className='app-nav__menu-label'>{t('nav.menu')}</span>
      </summary>
      <div className='app-nav__more-list'>
        {LINKS.map(([href, key]) => (
          <Link key={href} href={href} className='app-nav__menu-link' aria-current={pathname === href ? 'page' : undefined}>{t(key)}</Link>
        ))}
        {MORE.map(([href, key]) => (
          <Link key={href} href={href} aria-current={pathname === href ? 'page' : undefined}>{t(key)}</Link>
        ))}
        {children}
      </div>
    </details>
  )
}

/** The header of every page but the sign in one. */
const Navbar = ({ username, onField: field = false }) => {
  const { t } = useTranslation()
  const pathname = usePathname()
  const onField = field || FIELD_PAGES.includes(pathname) || pathname?.startsWith('/admin/')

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
        <MoreTools pathname={pathname}>
          {username && <Link href='/automations' aria-current={pathname === '/automations' ? 'page' : undefined}>{t('nav.automations')}</Link>}
          <InstallApp />
          {/* on phones, where the header has no room for it */}
          <span className='app-nav__menu-account'>
            {username
              ? <a href='/login' onClick={logOut}>{t('nav.logout')}</a>
              : <SignInLink />}
          </span>
        </MoreTools>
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
        ) : (
          <>
            <SignInLink className='app-nav__logout' />
            <Link href='/login?sign-up' className='app-nav__signup'>{t('nav.signUp')}</Link>
          </>
        )}
      </div>
    </header>
  )
}

export default Navbar
