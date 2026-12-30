"use client";

import React, { useDeferredValue, useEffect, useId, useRef, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useTranslation } from 'react-i18next'
import { LANGUAGES, baseLanguage, languageDir } from '../../i18n/settings'
import { POST_LIMITS, postPath, slugify } from '../../utils/blog'
import Markdown from './Markdown'
import { shrinkImage } from './shrinkImage'
import '../Converter/converter.css'
import '../field.css'
import '../field-app.css'
import './blog.css'

const FIELDS = ['title', 'slug', 'lang', 'translationKey', 'excerpt', 'content', 'coverUrl']
const same = (a, b) => FIELDS.every((f) => a[f] === b[f])

const storage = {
  read: (key) => { try { return JSON.parse(sessionStorage.getItem(key)) } catch { return null } },
  write: (key, value) => {
    try { if (value) sessionStorage.setItem(key, JSON.stringify(value)); else sessionStorage.removeItem(key) } catch { /* no storage: nothing is kept */ }
  },
}

/** Writes an article (post: the one to change, none for a new one). */
const PostEditor = ({ post }) => {
  const { t, i18n } = useTranslation()
  const router = useRouter()
  const id = useId()
  const area = useRef(null)
  const picture = useRef(null)
  const target = useRef('content') // where the chosen picture goes
  const key = `blogDraft:${post?.id ?? 'new'}`
  const [saved, setSaved] = useState(() => post ?? { title: '', slug: '', lang: baseLanguage(i18n.resolvedLanguage), translationKey: '', excerpt: '', content: '', coverUrl: '', status: 'draft' })
  const [form, setForm] = useState(saved)
  const [errors, setErrors] = useState({})
  const [status, setStatus] = useState(null) // { kind: 'ok' | 'error', text }
  const [busy, setBusy] = useState('')
  const [restored, setRestored] = useState(false)
  const ready = useRef(false)
  const content = useDeferredValue(form.content)
  const dirty = !same(form, saved)
  const published = saved.status === 'published'

  // what was typed and not saved comes back after a reload or a click on a link
  useEffect(() => {
    const kept = storage.read(key)
    if (kept && kept.updatedAt === saved.updatedAt && FIELDS.every((f) => typeof kept.form?.[f] === 'string') && !same(kept.form, saved)) {
      setForm((f) => ({ ...f, ...kept.form }))
      setRestored(true)
    }
    ready.current = true
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, when the page opens
  }, [])
  useEffect(() => {
    if (!ready.current) return
    const timer = setTimeout(() => storage.write(key, dirty
      ? { updatedAt: saved.updatedAt, form: Object.fromEntries(FIELDS.map((f) => [f, form[f]])) }
      : null), 300)
    return () => clearTimeout(timer)
  }, [form, dirty, key, saved.updatedAt])
  useEffect(() => {
    if (!dirty) return
    const warn = (e) => e.preventDefault()
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [dirty])

  const set = (field, value) => {
    setForm((f) => ({ ...f, [field]: value }))
    setErrors(({ [field]: _, ...rest }) => rest)
    setStatus(null)
  }

  const save = async (nextStatus) => {
    setBusy(nextStatus)
    setStatus(null)
    setErrors({})
    const sent = form
    try {
      const r = await fetch(post ? `/api/admin/posts/${post.id}` : '/api/admin/posts', {
        method: post ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...sent, status: nextStatus, updatedAt: saved.updatedAt }),
      })
      const body = await r.json().catch(() => ({}))
      if (!r.ok) {
        if (body.errors) {
          setErrors(body.errors)
          document.getElementById(`${id}-${FIELDS.find((f) => body.errors[f])}`)?.focus()
        }
        const code = { 401: 'signedOut', 403: 'forbidden', 404: 'notFound' }[r.status]
        setStatus({ kind: 'error', text: t(`blog.editor.errors.${body.errors ? 'fields' : body.code === 'changed' ? 'changed' : code ?? 'failed'}`) })
        return
      }
      const next = { ...body.post, coverUrl: body.post.coverUrl ?? '', translationKey: body.post.translationKey ?? '' }
      setRestored(false)
      if (!post) {
        storage.write(key, null)
        setSaved(sent) // nothing left to save: no warning while leaving
        router.replace(`/admin/blog/${next.id}`)
        return
      }
      setSaved(next)
      // what was typed during the request stays, and still has to be saved
      setForm((f) => (same(f, sent) ? next : f))
      setStatus({ kind: 'ok', text: t(nextStatus === 'published' ? 'blog.editor.published' : 'blog.editor.savedDraft') })
    } catch {
      setStatus({ kind: 'error', text: t('blog.editor.errors.failed') })
    } finally {
      setBusy('')
    }
  }

  // typed by the browser, so that Ctrl+Z takes it back
  const type = (text, from, to) => {
    const el = area.current
    el.focus()
    if (from !== undefined) el.setSelectionRange(from, to)
    if (!document.execCommand('insertText', false, text)) {
      el.setRangeText(text, el.selectionStart, el.selectionEnd, 'end')
      set('content', el.value)
    }
  }
  const wrap = (before, after, sample) => {
    const { selectionStart: from, selectionEnd: to, value } = area.current
    const text = value.slice(from, to) || sample
    type(before + text + after)
    area.current.setSelectionRange(from + before.length, from + before.length + text.length)
  }
  const prefix = (mark) => {
    const { selectionStart, selectionEnd, value } = area.current
    const from = value.lastIndexOf('\n', selectionStart - 1) + 1
    const end = value.indexOf('\n', selectionEnd)
    const to = end === -1 ? value.length : end
    type(value.slice(from, to).split('\n').map((line, i) => (typeof mark === 'function' ? mark(i) : mark) + line).join('\n'), from, to)
  }
  const tools = [
    ['title', () => prefix('## ')],
    ['bold', () => wrap('**', '**', t('blog.editor.sample'))],
    ['italic', () => wrap('*', '*', t('blog.editor.sample'))],
    ['list', () => prefix('- ')],
    ['numbers', () => prefix((i) => `${i + 1}. `)],
    ['quote', () => prefix('> ')],
    ['code', () => (area.current.value.slice(area.current.selectionStart, area.current.selectionEnd).includes('\n') ? wrap('```\n', '\n```', '') : wrap('`', '`', 'code'))],
    ['link', () => wrap('[', '](https://)', t('blog.editor.sample'))],
    ['image', () => choose('content')],
  ]

  const choose = (where) => {
    target.current = where
    picture.current.click()
  }
  const upload = async (file, where) => {
    setBusy('image')
    setStatus(null)
    try {
      const r = await fetch('/api/admin/images', { method: 'POST', headers: { 'Content-Type': 'application/octet-stream' }, body: await shrinkImage(file) })
      const body = await r.json().catch(() => ({}))
      if (!r.ok) throw new Error(['tooLarge', 'notImage'].includes(body.code) ? body.code : 'upload')
      if (where === 'coverUrl') set('coverUrl', body.url)
      else type(`\n\n![${file.name.replace(/\.[^.]+$/, '').replace(/[[\]\n]/g, ' ')}](${body.url})\n\n`)
    } catch (e) {
      setStatus({ kind: 'error', text: t(`blog.editor.errors.${['tooLarge', 'notImage'].includes(e.message) ? e.message : 'upload'}`) })
    } finally {
      setBusy('')
    }
  }

  const error = (field) => errors[field] && <span className="cv-field-error" id={`${id}-${field}-error`}>{t(`blog.editor.fieldErrors.${errors[field]}`)}</span>
  const input = (field) => ({
    id: `${id}-${field}`,
    className: 'cv-input',
    value: form[field],
    maxLength: POST_LIMITS[field],
    'aria-invalid': errors[field] ? true : undefined,
    'aria-describedby': errors[field] ? `${id}-${field}-error` : undefined,
    onChange: (e) => set(field, e.target.value),
  })
  const dir = languageDir(form.lang)
  const address = slugify(form.slug || form.title)

  return (
    <main className="field cv cv--field bl bl-editor">
      <p className="bl-top"><Link href="/admin/blog">{t('blog.admin.back')}</Link></p>
      <header className="bl-head bl-head--row">
        <h1 className="field-title bl-title">{t(post ? 'blog.editor.edit' : 'blog.admin.new')}</h1>
        <div className="cv-actions">
          <button type="button" className="cv-btn cv-btn--primary" disabled={Boolean(busy) || (published && !dirty)} onClick={() => save('published')}>{t(published ? 'blog.editor.update' : 'blog.editor.publish')}</button>
          <button type="button" className="cv-btn" disabled={Boolean(busy) || (!published && !dirty)} onClick={() => save('draft')}>{t(published ? 'blog.editor.unpublish' : 'blog.editor.save')}</button>
          {post && <Link className="cv-btn" href={postPath(saved.slug, saved.lang)} target="_blank">{t('blog.admin.view')}</Link>}
        </div>
      </header>

      <div role="status">
        {post && <p className="bl-state"><em className={`bl-status is-${saved.status}`}>{t(`blog.status.${saved.status}`)}</em>{dirty && t('blog.editor.unsaved')}</p>}
        {status?.kind === 'ok' && <p className="cv-banner cv-banner--ok">{status.text}</p>}
        {restored && dirty && (
          <p className="cv-banner">
            {t('blog.editor.restored')}{' '}
            <button type="button" className="cv-link" onClick={() => { setForm(saved); setRestored(false) }}>{t('blog.editor.discard')}</button>
          </p>
        )}
      </div>
      {status?.kind === 'error' && <p className="cv-banner cv-banner--error" role="alert">{status.text}</p>}

      <section className="cv-panel bl-form">
        <label className="bl-form__wide"><span>{t('blog.editor.title')}</span><input {...input('title')} dir={dir} />{error('title')}</label>
        <label>
          <span>{t('blog.editor.lang')}</span>
          <select id={`${id}-lang`} className="cv-select" value={form.lang} onChange={(e) => set('lang', e.target.value)}>
            {LANGUAGES.map((l) => <option key={l.code} value={l.code}>{l.label}</option>)}
          </select>
          {error('lang')}
        </label>
        <label>
          <span>{t('blog.editor.slug')}</span>
          <input {...input('slug')} dir="ltr" spellCheck="false" placeholder={slugify(form.title)} />
          {error('slug')}
          <small><bdi dir="ltr">{form.lang === 'en' ? '' : `/${form.lang}`}/blog/{address || '…'}</bdi>{published && form.slug !== saved.slug && <> · {t('blog.editor.slugWarning')}</>}</small>
        </label>
        <label className="bl-form__wide">
          <span>{t('blog.editor.translationKey')}</span>
          <input {...input('translationKey')} dir="ltr" spellCheck="false" placeholder="excel-to-json-guide" />
          {error('translationKey')}
          <small>{t('blog.editor.translationKeyHint')}</small>
        </label>
        <label className="bl-form__wide">
          <span>{t('blog.editor.excerpt')}</span>
          <textarea {...input('excerpt')} rows={2} dir={dir} />
          {error('excerpt')}
        </label>
        <div className="bl-form__wide bl-cover">
          <span>{t('blog.editor.cover')}</span>
          {form.coverUrl && <img src={form.coverUrl} alt="" />}
          <span className="bl-cover__tools">
            <button type="button" className="cv-btn" id={`${id}-coverUrl`} disabled={Boolean(busy)} onClick={() => choose('coverUrl')}>{t(form.coverUrl ? 'blog.editor.coverChange' : 'blog.editor.coverAdd')}</button>
            {form.coverUrl && <button type="button" className="cv-btn" onClick={() => set('coverUrl', '')}>{t('blog.editor.coverRemove')}</button>}
          </span>
          {error('coverUrl')}
        </div>
      </section>

      <div className="bl-write">
        <section className="cv-panel">
          <div className="bl-tools" role="group" aria-label={t('blog.editor.tools.label')}>
            {tools.map(([name, run]) => (
              // the text keeps its selection when a button is pressed
              <button key={name} type="button" className="cv-btn cv-btn--small" disabled={name === 'image' && Boolean(busy)} onMouseDown={(e) => e.preventDefault()} onClick={run}>{t(`blog.editor.tools.${name}`)}</button>
            ))}
          </div>
          <label className="visually-hidden" htmlFor={`${id}-content`}>{t('blog.editor.content')}</label>
          <textarea {...input('content')} ref={area} className="bl-area" dir={dir} lang={form.lang} placeholder={t('blog.editor.placeholder')}
            onPaste={(e) => {
              const file = [...e.clipboardData.files].find((f) => f.type.startsWith('image/'))
              if (file && !busy) { e.preventDefault(); upload(file, 'content') }
            }} />
          {error('content')}
          {busy === 'image' && <p className="bl-uploading" role="status">{t('blog.editor.uploading')}</p>}
        </section>
        <section className="cv-panel bl-preview" aria-label={t('blog.editor.preview')}>
          <p className="bl-preview__label">{t('blog.editor.preview')}</p>
          <div lang={form.lang} dir={dir}>
            <h2 className="bl-article__title">{form.title}</h2>
            <Markdown text={content} />
          </div>
        </section>
      </div>
      <input ref={picture} type="file" hidden accept="image/png,image/jpeg,image/webp,image/gif"
        onChange={(e) => {
          const file = e.target.files?.[0]
          e.target.value = ''
          if (file) upload(file, target.current)
        }} />
    </main>
  )
}

export default PostEditor
