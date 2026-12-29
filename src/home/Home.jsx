"use client";

import React from 'react'
import Link from 'next/link'
import { useTranslation } from 'react-i18next'
import LanguageSwitcher from '../Components/LanguageSwitcher'
import { BrandMark } from '../Components/Mascot'
import Story from './Story'
import HomeDemo from './HomeDemo'
import Climber from './Climber'
import './home.css'

const READS = ['.xlsx', '.xlsm', '.xlsb', '.xls', '.xlam', '.csv', '.ods', '.json', '.sql']
const WRITES = ['JSON', 'JSON Lines', 'CSV', 'Excel', 'PostgreSQL', 'MySQL', 'SQLite', 'SQL Server', 'Mermaid', 'PNG']

const Brand = () => {
  const { t } = useTranslation()
  return (
    <Link href="/" className="home-brand">
      <BrandMark />
      {t('nav.logo')}
    </Link>
  )
}

const logOut = async (e) => {
  e.preventDefault()
  await fetch('/api/auth/logout', { method: 'POST' }).catch(() => {})
  window.location.href = '/'
}

const Home = ({ signedIn = false }) => {
  const { t } = useTranslation()

  return (
    <div className="home">
      <header className="home-header">
        <Brand />
        <nav className="home-header__nav" aria-label={t('nav.home')}>
          <Link href="/excel-to-json">{t('nav.excelToJson')}</Link>
          <Link href="/visualizer">{t('nav.visualizer')}</Link>
          <Link href="/support">{t('nav.contactUs')}</Link>
        </nav>
        <div className="home-header__account">
          <LanguageSwitcher />
          {signedIn ? (
            <a className="home-link" href="/login" onClick={logOut}>{t('nav.logout')}</a>
          ) : (
            <>
              <Link className="home-link" href="/login?sign-in">{t('nav.signIn')}</Link>
              <Link className="home-btn home-btn--small" href="/login?sign-up">{t('nav.signUp')}</Link>
            </>
          )}
        </div>
      </header>

      <main>
        <Story />

        <section id="demo" className="try" aria-labelledby="demo-title">
          <h2 id="demo-title" className="section-title">{t('home.demo.title')}</h2>
          <HomeDemo />
        </section>

        <dl className="formats">
          <div className="formats__row">
            <dt>{t('home.formats.reads')}</dt>
            <dd>{READS.map((f) => <span key={f} dir="ltr">{f}</span>)}</dd>
          </div>
          <div className="formats__row">
            <dt>{t('home.formats.writes')}</dt>
            <dd>{WRITES.map((f) => <span key={f} dir="ltr">{f}</span>)}</dd>
          </div>
        </dl>

        <section className="closing" aria-labelledby="closing-title">
          <div>
            <h2 id="closing-title" className="closing__title">{t('home.closing.title')}</h2>
            <p className="closing__text">{t('home.closing.text')}</p>
          </div>
          <div className="closing__actions">
            {signedIn ? (
              <Link className="home-btn home-btn--light" href="/excel-to-json">{t('home.cta')}</Link>
            ) : (
              <>
                <Link className="home-btn home-btn--light" href="/login?sign-up">{t('nav.signUp')}</Link>
                <Link className="home-link home-link--light" href="/login?sign-in">{t('nav.signIn')}</Link>
              </>
            )}
          </div>
        </section>
      </main>

      <footer className="home-footer">
        <Brand />
        <Link className="home-link" href="/support">{t('nav.contactUs')}</Link>
      </footer>

      <Climber />
    </div>
  )
}

export default Home
