"use client";

import React, { useState } from 'react'
import Link from 'next/link'
import { useTranslation } from 'react-i18next'
import { LANGUAGES, baseLanguage, languageDir } from '../../i18n/settings'
import { postPath } from '../../utils/blog'
import Mascot from '../Mascot'
import { formatDay } from './date'
import '../field.css'
import './blog.css'

const PAGE = 12

/**
 * The published articles: those in the language of the reader first, the others one click away.
 * lang: the language named by the address (/fr/blog), which then comes first.
 */
const PostList = ({ posts, admin, lang: named = null }) => {
  const { t, i18n } = useTranslation()
  const own = named ?? baseLanguage(i18n.resolvedLanguage)
  const [chosen, setChosen] = useState(null)
  const [count, setCount] = useState(PAGE)
  const langs = LANGUAGES.filter(({ code }) => posts.some((p) => p.lang === code))
  const lang = chosen ?? (langs.some(({ code }) => code === own) ? own : 'all')
  const shown = posts.filter((p) => lang === 'all' || p.lang === lang)

  return (
    <main className="field bl">
      <header className="bl-head">
        <h1 className="field-title">{t('blog.title')}</h1>
        <p className="field-text">{t('blog.text')}</p>
        {admin && <p className="field-actions"><Link className="field-btn field-btn--light" href="/admin/blog">{t('blog.manage')}</Link></p>}
      </header>

      {langs.length > 1 && (
        <div className="bl-langs" role="group" aria-label={t('blog.language')}>
          {[{ code: 'all', label: t('blog.all') }, ...langs].map(({ code, label }) => (
            <button key={code} type="button" lang={code === 'all' ? undefined : code} aria-pressed={lang === code} onClick={() => { setChosen(code); setCount(PAGE) }}>{label}</button>
          ))}
        </div>
      )}

      {posts.length === 0
        ? <div className="bl-none">
          <Mascot pose="empty" motion="none" className="bl-none__mascot" />
          <p>{t('blog.none')}</p>
        </div>
        : <ul className="bl-list">
          {shown.slice(0, count).map((post) => (
            <li key={post.slug} className="bl-card" lang={post.lang} dir={languageDir(post.lang)}>
              {post.coverUrl && <img className="bl-card__cover" src={post.coverUrl} alt="" loading="lazy" />}
              <div className="bl-card__body">
                <h2><Link href={postPath(post.slug, post.lang)}>{post.title}</Link></h2>
                {post.excerpt && <p>{post.excerpt}</p>}
                <time dateTime={post.publishedAt}>{formatDay(post.publishedAt, post.lang)}</time>
              </div>
            </li>
          ))}
        </ul>}
      {shown.length > count && (
        <p className="field-actions"><button type="button" className="field-btn field-btn--light" onClick={() => setCount((n) => n + PAGE)}>{t('blog.more')}</button></p>
      )}
    </main>
  )
}

export default PostList
