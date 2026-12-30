"use client";

import React from 'react'
import Link from 'next/link'
import { useTranslation } from 'react-i18next'
import { languageDir } from '../../i18n/settings'
import Markdown from './Markdown'
import { formatDay } from './date'
import '../field.css'
import './blog.css'

const Article = ({ post }) => {
  const { t } = useTranslation()
  return (
    <main className="field bl">
      <p className="bl-top">
        <Link href="/blog">{t('blog.back')}</Link>
        {post.canEdit && <Link href={`/admin/blog/${post.id}`}>{t('blog.edit')}</Link>}
      </p>
      {post.status !== 'published' && <p className="bl-draft" role="status">{t('blog.draftNote')}</p>}
      <article className="field-card bl-article" lang={post.lang} dir={languageDir(post.lang)}>
        <h1 className="bl-article__title">{post.title}</h1>
        {post.publishedAt && <time className="bl-article__date" dateTime={post.publishedAt}>{formatDay(post.publishedAt, post.lang)}</time>}
        {post.coverUrl && <img className="bl-article__cover" src={post.coverUrl} alt="" />}
        <Markdown text={post.content} />
      </article>
      <aside className="bl-try">
        <p>{t('blog.try')}</p>
        <Link className="field-btn" href="/excel-to-json">{t('home.cta')}</Link>
      </aside>
    </main>
  )
}

export default Article
