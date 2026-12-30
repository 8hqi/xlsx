"use client";

import React from 'react'
import Link from 'next/link'
import { useTranslation } from 'react-i18next'
import { BrandMark } from '../Components/Mascot'
import Navbar from '../Components/Navbar'
import Story from './Story'
import HomeDemo from './HomeDemo'
import Climber from './Climber'
import { TOOLS, TOOL_GROUPS, toolName } from '@/landing/tools'
import { useLocalePath } from '@/landing/useLocalePath'
import './home.css'

// [format, icon]
const READS = [['.xlsx', 'sheet'], ['.xlsm', 'sheet'], ['.xlsb', 'sheet'], ['.xls', 'sheet'], ['.xlam', 'sheet'], ['.csv', 'csv'], ['.ods', 'sheet'], ['.json', 'json'], ['.sql', 'db']]
const WRITES = [['JSON', 'json'], ['JSON Lines', 'lines'], ['CSV', 'csv'], ['Excel', 'sheet'], ['PostgreSQL', 'db'], ['MySQL', 'db'], ['SQLite', 'db'], ['SQL Server', 'db'], ['Mermaid', 'diagram'], ['PNG', 'image']]

// line icons on a 24 grid, drawn with the current color
const ICONS = {
  sheet: <><rect x='3.5' y='4' width='17' height='16' rx='2.5' /><path d='M3.5 9.5h17M3.5 14.5h17M9.5 9.5V20' /></>,
  csv: <><path d='M6 3.5h8.5l4 4V20a.5.5 0 0 1-.5.5H6a.5.5 0 0 1-.5-.5V4a.5.5 0 0 1 .5-.5Z' /><path d='M14 3.5V8h4.5M8.5 12.5h7M8.5 16h7' /></>,
  json: <path d='M9 4H8a2 2 0 0 0-2 2v3.5A2.5 2.5 0 0 1 3.5 12 2.5 2.5 0 0 1 6 14.5V18a2 2 0 0 0 2 2h1M15 4h1a2 2 0 0 1 2 2v3.5a2.5 2.5 0 0 0 2.5 2.5 2.5 2.5 0 0 0-2.5 2.5V18a2 2 0 0 1-2 2h-1' />,
  lines: <path d='M4 6.5h1.5M4 12h1.5M4 17.5h1.5M9 6.5h11M9 12h11M9 17.5h7' />,
  db: <><ellipse cx='12' cy='6' rx='7.5' ry='2.75' /><path d='M4.5 6v12c0 1.5 3.4 2.75 7.5 2.75s7.5-1.25 7.5-2.75V6M4.5 12c0 1.5 3.4 2.75 7.5 2.75s7.5-1.25 7.5-2.75' /></>,
  diagram: <><rect x='3.5' y='3.5' width='7' height='5.5' rx='1.5' /><rect x='13.5' y='15' width='7' height='5.5' rx='1.5' /><path d='M7 9v3.5a2 2 0 0 0 2 2h4.5' /></>,
  image: <><rect x='3.5' y='4.5' width='17' height='15' rx='2.5' /><circle cx='9' cy='10' r='1.75' /><path d='m4 18 5-5 3.5 3.5L15 14l5 5' /></>,
  reads: <><path d='M12 3.5v10M8 9.5l4 4 4-4' /><path d='M4.5 14v4a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2v-4' /></>,
  writes: <><path d='M12 14V4M8 8l4-4 4 4' /><path d='M4.5 14v4a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2v-4' /></>,
}

const Icon = ({ name }) => (
  <svg viewBox='0 0 24 24' width='24' height='24' aria-hidden='true' className='formats__icon' fill='none'
    stroke='currentColor' strokeWidth='1.75' strokeLinecap='round' strokeLinejoin='round'>{ICONS[name]}</svg>
)

// one row of formats: the label stays, the formats run under it (twice, so the loop has no seam)
const FormatRow = ({ label, icon, formats, reverse }) => {
  const items = formats.map(([f, kind]) => <span key={f} className='formats__item'><Icon name={kind} />{f}</span>)
  return (
    <div className={`formats__row${reverse ? ' formats__row--reverse' : ''}`}>
      <dt><Icon name={icon} />{label}</dt>
      <dd dir='ltr'>
        <div className='formats__track'>
          <div className='formats__list'>{items}</div>
          <div className='formats__list' aria-hidden='true'>{items}</div>
        </div>
      </dd>
    </div>
  )
}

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
  const to = useLocalePath()
  return (
    <Link href={to('/')} className="home-brand">
      <BrandMark />
      {t('nav.logo')}
    </Link>
  )
}

// every tool, as the cells of a sheet: pointing at one selects it, and the preview
// beside the list writes it as a formula and draws its "from → to"
const Glyph = ({ parts, className }) => (
  <span className={className} aria-hidden="true" dir="ltr">
    {parts.map((part, i) => <span key={i} className={i === 1 ? 'toolsheet__op' : 'toolsheet__cell'} style={{ '--i': i }}>{part}</span>)}
  </span>
)

const ToolSheet = () => {
  const { t } = useTranslation()
  const to = useLocalePath()
  const tools = Object.entries(TOOLS)
  const [active, setActive] = React.useState(tools[0][0])
  const tool = TOOLS[active]
  const name = t(tool.key)
  return (
    <section className="toolsheet" aria-labelledby="tools-title">
      <h2 id="tools-title" className="section-title">{t('home.tools.title')}</h2>
      <p className="toolsheet__text">{t('home.tools.text')}</p>
      <div className="toolsheet__book">
        <div className="toolsheet__list">
          {TOOL_GROUPS.map((group) => (
            <div key={group} className="toolsheet__group">
              <h3 className="toolsheet__group-title">{t(`home.tools.groups.${group}`)}</h3>
              <ul>
                {tools.filter(([, item]) => item.group === group).map(([href, item]) => (
                  <li key={href}>
                    <Link
                      href={to(href)}
                      className="toolsheet__row"
                      data-active={href === active || undefined}
                      onMouseEnter={() => setActive(href)}
                      onFocus={() => setActive(href)}
                    >
                      <span className="toolsheet__name">{t(item.key)}</span>
                      <span className="toolsheet__what">{t(`nav.desc.${toolName(item.key)}`)}</span>
                      <Glyph parts={item.glyph} className="toolsheet__glyph" />
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>

        {/* the same tool again, larger: for the eye only, the list above carries the links */}
        <div className="toolsheet__preview" aria-hidden="true">
          <div className="toolsheet__bar" dir="ltr">
            <span className="toolsheet__fx">fx</span>
            <code key={active} className="toolsheet__formula">{tool.formula}</code>
          </div>
          <div className="toolsheet__heads" dir="ltr">
            {'ABCDEFGHIJ'.split('').map((letter) => <span key={letter}>{letter}</span>)}
          </div>
          <div className="toolsheet__stage">
            <Glyph key={active} parts={tool.glyph} className="toolsheet__big" />
            <p className="toolsheet__title">{name}</p>
            <p className="toolsheet__desc">{t(`nav.desc.${toolName(tool.key)}`)}</p>
            <Link href={to(active)} className="toolsheet__open" tabIndex={-1}>{t('home.tools.open', { tool: name })}</Link>
          </div>
        </div>
      </div>
    </section>
  )
}

const FEATURES = ['browser', 'free', 'saved', 'automations', 'app', 'languages']

const Features = () => {
  const { t } = useTranslation()
  return (
    <section className="extras" aria-labelledby="extras-title">
      <h2 id="extras-title" className="extras__title">{t('home.features.title')}</h2>
      <ul className="extras__list">
        {FEATURES.map((id) => (
          <li key={id}>
            <h3>{t(`home.features.items.${id}.title`)}</h3>
            <p>{t(`home.features.items.${id}.text`)}</p>
          </li>
        ))}
      </ul>
    </section>
  )
}

const Home = ({ signedIn = false, username }) => {
  const { t } = useTranslation()
  const to = useLocalePath()
  return (
    <div className="home">
      <div className="home-header"><Navbar username={username} onField /></div>

      <main>
        <Story />

        <section id="demo" className="try" aria-labelledby="demo-title">
          <h2 id="demo-title" className="section-title">{t('home.demo.title')}</h2>
          <HomeDemo />
        </section>

        <ToolSheet />

        <dl className="formats">
          <FormatRow label={t('home.formats.reads')} icon='reads' formats={READS} />
          <FormatRow label={t('home.formats.writes')} icon='writes' formats={WRITES} reverse />
        </dl>

        <Features />
      </main>

      {/* the sloth walks along its top edge (Climber.jsx) */}
      <footer className="closing">
        <div>
          <h2 className="closing__title">{t('home.closing.title')}</h2>
          <p className="closing__text">{t('home.closing.text')}</p>
        </div>
        <div className="closing__actions">
          <Link className="home-btn home-btn--light" href={to('/excel-to-json')}>{t('home.cta')}</Link>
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
                {links.map(([href, key]) => <li key={href}><Link href={to(href)}>{t(key)}</Link></li>)}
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
