"use client";

import React, { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { useTranslation } from 'react-i18next'
import { useLocalePath, useRoutePath } from '@/landing/useLocalePath'
import LanguageSwitcher from './LanguageSwitcher'
import { BrandMark } from './Mascot'
import InstallApp from './InstallApp'
import { SignInLink } from './SignedIn'
import './Navbar.css'

// [href, key, glyph]: the glyph is the "from → to" drawn on the card of the menu (format names, not translated)
const LINKS = [
  ['/', 'nav.home', ['MCP', '+', 'KIT']],
  ['/excel-to-json', 'nav.excelToJson', ['XLSX', '→', '{ }']],
  ['/json-structure', 'nav.jsonStructure', ['{ }', '⇢', '{ { } }']],
  ['/test-api', 'nav.testApi', ['GET', '→', '200']],
  ['/fake-data', 'nav.fakeData', ['A1', '×', '1000']],
  ['/support', 'nav.contactUs', ['@']],
]

// in the "More tools" menu, after the main tools
const MORE = [
  ['/combine', 'nav.combine', ['XLSX', '+', 'XLSX']],
  ['/compare', 'nav.compare', ['A', '≠', 'B']],
  ['/api-to-excel', 'nav.apiToExcel', ['API', '→', 'XLSX']],
  ['/mcp', 'nav.mcp', ['MCP', '→', 'XLSX']],
  ['/excel-to-mcp', 'nav.excelToMcp', ['XLSX', '→', 'MCP']],
  ['/mcp-server', 'nav.mcpServer', ['XLSX', '⇄', 'AI']],
  ['/visualizer', 'nav.visualizer', ['{ }', '→', '◇–◇']],
  ['/blog', 'nav.blog', ['Aa']],
]

const AUTOMATIONS = ['/automations', 'nav.automations', ['XLSX', '↻', '@']]

// the words of the ticker, and the page each one opens
const TICKER = [
  ['JSON', '/excel-to-json'],
  ['SQL', '/excel-to-json'],
  ['MCP', '/excel-to-mcp'],
]
const TICKER_TILES = Math.max(...TICKER.map(([word]) => word.length))

// app pages drawn on the periwinkle field (field.css)
const FIELD_PAGES = ['/excel-to-json', '/json-structure', '/test-api', '/visualizer', '/combine', '/compare', '/api-to-excel', '/mcp', '/excel-to-mcp', '/mcp-server', '/fake-data', '/account', '/automations']

const keyName = (key) => key.slice('nav.'.length)

/** "Excel to JSON / SQL / MCP": the letters flip like a departure board. Still while pointed at, and for reduced motion. */
const Ticker = () => {
  const { t } = useTranslation()
  const [index, setIndex] = useState(0)
  const [held, setHeld] = useState(false)

  useEffect(() => {
    if (held || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const timer = setInterval(() => setIndex((i) => (i + 1) % TICKER.length), 2800)
    return () => clearInterval(timer)
  }, [held])

  const to = useLocalePath()
  const [word, path] = TICKER[index]
  const href = to(path)
  const hold = () => setHeld(true)
  const release = () => setHeld(false)

  return (
    <Link href={href} className='app-nav__ticker' aria-label={`${t('nav.ticker.label')} ${word}`}
      onMouseEnter={hold} onMouseLeave={release} onFocus={hold} onBlur={release}>
      <span className='app-nav__ticker-badge' aria-hidden='true'>
        <svg viewBox='0 0 20 20' width='18' height='18'>
          <rect x='2.5' y='2.5' width='15' height='15' rx='3' fill='none' stroke='currentColor' strokeWidth='1.6' />
          <path d='M2.5 8h15M8 8v9.5' fill='none' stroke='currentColor' strokeWidth='1.6' />
        </svg>
      </span>
      <span className='app-nav__ticker-text' aria-hidden='true'>
        <span className='app-nav__ticker-label'>{t('nav.ticker.label')}</span>
        <span className='app-nav__ticker-word' dir='ltr'>
          {Array.from({ length: TICKER_TILES }, (_, i) => (
            <span key={`${index}-${i}`} className='app-nav__flap' style={{ '--i': i }}>{word[i] ?? ''}</span>
          ))}
        </span>
      </span>
    </Link>
  )
}

const ToolCard = ({ tool: [href, key, glyph], pathname, className }) => {
  const { t } = useTranslation()
  const to = useLocalePath()
  return (
    <Link href={to(href)} className={`app-nav__card${className ? ` ${className}` : ''}`} aria-current={pathname === href ? 'page' : undefined}>
      <span className='app-nav__glyph' aria-hidden='true' dir='ltr'>
        {glyph.map((part, i) => <span key={i} className={i === 1 ? 'app-nav__glyph-op' : 'app-nav__glyph-cell'}>{part}</span>)}
      </span>
      <span className='app-nav__card-title'>{t(key)}</span>
      <span className='app-nav__card-text'>{t(`nav.desc.${keyName(key)}`)}</span>
    </Link>
  )
}

// on narrow screens (Navbar.css) this menu holds the main links too, and is called "Menu"
const MoreTools = ({ pathname, username, children }) => {
  const { t } = useTranslation()
  const menu = useRef(null)
  const to = useLocalePath()
  const tools = username ? [...MORE, AUTOMATIONS] : MORE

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

  // with a mouse, it also opens on hover, and closes when the pointer leaves it (a short delay crosses the gap
  // to the panel). A click while it is open by hover keeps it open, until a click elsewhere or Escape.
  const hovered = useRef(false)
  const leaveTimer = useRef(null)
  useEffect(() => () => clearTimeout(leaveTimer.current), [])
  const canHover = () => window.matchMedia('(hover: hover) and (pointer: fine)').matches
  const enter = () => {
    const el = menu.current
    if (!el || !canHover()) return
    clearTimeout(leaveTimer.current)
    if (!el.open) {
      hovered.current = true
      el.open = true
    }
  }
  const leave = () => {
    if (!hovered.current) return
    clearTimeout(leaveTimer.current)
    leaveTimer.current = setTimeout(() => {
      if (menu.current) menu.current.open = false
    }, 250)
  }
  const pin = (e) => {
    if (hovered.current && menu.current?.open) {
      e.preventDefault()
      hovered.current = false
    }
  }
  const toggled = () => { if (!menu.current?.open) hovered.current = false }

  return (
    <details className='app-nav__more' ref={menu} onMouseEnter={enter} onMouseLeave={leave} onToggle={toggled}>
      <summary className={tools.some(([href]) => href === pathname) ? 'is-current' : undefined} onClick={pin}>
        <span className='app-nav__more-label'>{t('nav.more')}</span>
        <span className='app-nav__menu-label'>{t('nav.menu')}</span>
      </summary>
      <div className='app-nav__panel'>
        <div className='app-nav__intro'>
          <img src='/images/brand/mascot-main.webp' alt='' aria-hidden='true' className='app-nav__intro-mascot' draggable={false} />
          <p className='app-nav__intro-title'>{t('nav.panel.title')}</p>
          <p className='app-nav__intro-text'>{t('nav.panel.text')}</p>
          <Link href={to('/')} className='app-nav__intro-link'>{t('nav.panel.home')}</Link>
        </div>
        <div className='app-nav__cards'>
          {LINKS.map((tool) => <ToolCard key={tool[0]} tool={tool} pathname={pathname} className='app-nav__menu-link' />)}
          {tools.map((tool) => <ToolCard key={tool[0]} tool={tool} pathname={pathname} />)}
        </div>
        <div className='app-nav__panel-foot'>{children}</div>
      </div>
    </details>
  )
}

const Arrow = () => (
  <svg viewBox='0 0 16 16' width='14' height='14' aria-hidden='true' className='app-nav__arrow'>
    <path d='M2.5 8h10M8.5 3.5 13 8l-4.5 4.5' fill='none' stroke='currentColor' strokeWidth='1.8' strokeLinecap='round' strokeLinejoin='round' />
  </svg>
)

/** The header of every page but the sign in one. */
const Navbar = ({ username, onField: field = false }) => {
  const { t } = useTranslation()
  const pathname = useRoutePath()
  const to = useLocalePath()
  const onField = field || FIELD_PAGES.includes(pathname) || pathname?.startsWith('/admin/')

  const logOut = async (e) => {
    e.preventDefault()
    await fetch("/api/auth/logout", { method: "POST" }).catch(() => {})
    window.location.href = "/login"
  }

  return (
    <header className={`app-nav${onField ? ' app-nav--field' : ''}`}>
      <Link href={to('/')} className='app-nav__logo'><BrandMark />{t('nav.logo')}</Link>

      <nav className='app-nav__links' aria-label={t('nav.home')}>
        <MoreTools pathname={pathname} username={username}>
          <InstallApp />
          {/* on phones, where the header has no room for it */}
          <span className='app-nav__menu-account'>
            {username
              ? <a href='/login' onClick={logOut}>{t('nav.logout')}</a>
              : <SignInLink />}
          </span>
        </MoreTools>
        {LINKS.map(([href, key]) => (
          <Link key={href} href={to(href)} aria-current={pathname === href ? 'page' : undefined}>{t(key)}</Link>
        ))}
      </nav>

      <Ticker />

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
            <Link href='/login?sign-up' className='app-nav__signup'>
              <span>{t('nav.signUp')}</span>
              <span className='app-nav__signup-disc'><Arrow /></span>
            </Link>
          </>
        )}
      </div>
    </header>
  )
}

export default Navbar
