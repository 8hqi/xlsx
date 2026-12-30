"use client";

import React, { useState } from 'react'
import Link from 'next/link'
import { useTranslation } from 'react-i18next'
import { LANGUAGES } from '../../i18n/settings'
import { postPath } from '../../utils/blog'
import '../Converter/converter.css'
import '../field.css'
import '../field-app.css'
import './blog.css'

const AdminPosts = ({ posts }) => {
  const { t, i18n } = useTranslation()
  const [gone, setGone] = useState([]) // deleted since the page was opened
  const [confirm, setConfirm] = useState(null)
  const [error, setError] = useState('')
  const list = posts.filter((p) => !gone.includes(p.id))

  const remove = async (post) => {
    setConfirm(null)
    setError('')
    const r = await fetch(`/api/admin/posts/${post.id}`, { method: 'DELETE' }).catch(() => null)
    if (r?.ok || r?.status === 404) setGone((ids) => [...ids, post.id])
    else setError(t('blog.admin.deleteError', { title: post.title }))
  }

  return (
    <main className="field cv cv--field bl">
      <header className="bl-head bl-head--row">
        <h1 className="field-title bl-title">{t('blog.admin.title')}</h1>
        <Link className="field-btn" href="/admin/blog/new">{t('blog.admin.new')}</Link>
      </header>
      {error && <p className="cv-banner cv-banner--error" role="alert">{error}</p>}
      <section className="cv-panel">
        {list.length === 0
          ? <p className="cv-empty-note">{t('blog.admin.none')}</p>
          : <ul className="bl-rows">
            {list.map((post) => (
              <li key={post.id}>
                <div className="bl-rows__text">
                  <Link href={`/admin/blog/${post.id}`} dir="auto">{post.title}</Link>
                  <span>
                    <em className={`bl-status is-${post.status}`}>{t(`blog.status.${post.status}`)}</em>
                    {LANGUAGES.find((l) => l.code === post.lang)?.label}
                    {' · '}
                    <span suppressHydrationWarning>{t('blog.admin.updated', { date: new Date(post.updatedAt).toLocaleString(i18n.resolvedLanguage, { dateStyle: 'medium', timeStyle: 'short' }) })}</span>
                  </span>
                </div>
                {confirm === post.id
                  ? <span className="bl-rows__tools">
                    <button type="button" className="cv-btn cv-btn--danger" onClick={() => remove(post)}>{t('blog.admin.deleteSure')}</button>
                    <button type="button" className="cv-btn" onClick={() => setConfirm(null)}>{t('apiTester.cancel')}</button>
                  </span>
                  : <span className="bl-rows__tools">
                    <Link className="cv-btn" href={postPath(post.slug, post.lang)}>{t('blog.admin.view')}</Link>
                    <button type="button" className="cv-btn" aria-label={t('mappings.deleteNamed', { name: post.title })} onClick={() => setConfirm(post.id)}>{t('mappings.delete')}</button>
                  </span>}
              </li>
            ))}
          </ul>}
      </section>
    </main>
  )
}

export default AdminPosts
