"use client";

import React from 'react'
import Link from 'next/link'
import { useTranslation } from 'react-i18next'
import { BrandMark } from '../Components/Mascot'
import Navbar from '../Components/Navbar'
import Story from './Story'
import HomeDemo from './HomeDemo'
import Climber from './Climber'
import './home.css'

const READS = ['.xlsx', '.xlsm', '.xlsb', '.xls', '.xlam', '.csv', '.ods', '.json', '.sql']
const WRITES = ['JSON', 'JSON Lines', 'CSV', 'Excel', 'PostgreSQL', 'MySQL', 'SQLite', 'SQL Server', 'Mermaid', 'PNG']

// the links of the footer
const FILE_TOOLS = [
  ['/excel-to-json', 'nav.excelToJson'],
  ['/combine', 'nav.combine'],
  ['/compare', 'nav.compare'],
  ['/api-to-excel', 'nav.apiToExcel'],
  ['/mcp', 'nav.mcp'],
  ['/excel-to-mcp', 'nav.excelToMcp'],
  ['/mcp-server', 'nav.mcpServer'],
]
const DATA_TOOLS = [
  ['/fake-data', 'nav.fakeData'],
  ['/json-structure', 'nav.jsonStructure'],
  ['/test-api', 'nav.testApi'],
  ['/visualizer', 'nav.visualizer'],
]

const Brand = () => {
  const { t } = useTranslation()
  return (
    <Link href="/" className="home-brand">
      <BrandMark />
      {t('nav.logo')}
    </Link>
  )
}

const Home = ({ signedIn = false, username }) => {
  const { t } = useTranslation()
  return (
    <div className="home">
      <div className="home-header"><Navbar username={username} onField /></div>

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
      </main>

      {/* the sloth walks along its top edge (Climber.jsx) */}
      <footer className="closing">
        <div>
          <h2 className="closing__title">{t('home.closing.title')}</h2>
          <p className="closing__text">{t('home.closing.text')}</p>
        </div>
        <div className="closing__actions">
          <Link className="home-btn home-btn--light" href="/excel-to-json">{t('home.cta')}</Link>
          {!signedIn && <Link className="home-link home-link--light" href="/login?sign-up">{t('nav.signUp')}</Link>}
        </div>

        <nav className="closing__links" aria-label={t('home.footer.label')}>
          {[
            [t('home.footer.files'), FILE_TOOLS],
            [t('home.footer.data'), DATA_TOOLS],
            [t('home.footer.site'), [signedIn ? ['/account', 'nav.account'] : ['/login', 'nav.signIn'], ['/blog', 'nav.blog'], ['/support', 'nav.contactUs']]],
          ].map(([title, links]) => (
            <div key={title}>
              <h3>{title}</h3>
              <ul>
                {links.map(([href, key]) => <li key={href}><Link href={href}>{t(key)}</Link></li>)}
              </ul>
            </div>
          ))}
        </nav>

        <div className="closing__end">
          <Brand />
          <p>{t('home.footer.about')}</p>
        </div>
      </footer>

      <Climber />
    </div>
  )
}

export default Home
