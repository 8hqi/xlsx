"use client";

import React, { useState } from 'react'
import Link from 'next/link'
import { useTranslation } from 'react-i18next'
import { isVideo, megabytes } from '../../utils/contact'
import '../Converter/converter.css'
import '../field.css'
import '../field-app.css'
import '../Blog/blog.css'
import './messages.css'

const address = (file) => `/api/admin/contact-files/${file.id}`

/** The messages of the contact form, with their pictures and videos. */
const AdminMessages = ({ messages, older, newest }) => {
  const { t, i18n } = useTranslation()
  const [gone, setGone] = useState([]) // deleted since the page was opened
  const [confirm, setConfirm] = useState(null)
  const [error, setError] = useState('')
  const list = messages.filter((m) => !gone.includes(m.id))
  const size = (bytes) => t('contact.megabytes', { size: megabytes(bytes, i18n.resolvedLanguage) })

  const remove = async (id) => {
    setConfirm(null)
    setError('')
    const r = await fetch(`/api/admin/messages/${id}`, { method: 'DELETE' }).catch(() => null)
    if (r?.ok || r?.status === 404) setGone((ids) => [...ids, id])
    else setError(t('contact.admin.deleteError'))
  }

  return (
    <main className="field cv cv--field bl">
      <header className="bl-head"><h1 className="field-title bl-title">{t('contact.admin.title')}</h1></header>
      {error && <p className="cv-banner cv-banner--error" role="alert">{error}</p>}
      {list.length === 0 && <p className="cv-panel cv-empty-note">{t('contact.admin.none')}</p>}
      <ul className="ms-list">
        {list.map((m) => (
          <li key={m.id} className="cv-panel ms-item">
            <header className="ms-head">
              <div className="ms-who">
                <h2 dir="auto">{m.name}</h2>
                <a href={`mailto:${encodeURIComponent(m.email).replace('%40', '@')}`} dir="ltr">{m.email}</a>
              </div>
              <p className="ms-when">
                <em className="ms-topic">{t(`contact.topics.${m.topic}`)}</em>
                <time dateTime={m.createdAt} suppressHydrationWarning>{new Date(m.createdAt).toLocaleString(i18n.resolvedLanguage, { dateStyle: 'medium', timeStyle: 'short' })}</time>
              </p>
            </header>
            <p className="ms-text" dir="auto">{m.message}</p>
            {m.files.length > 0 && (
              <ul className="ms-files">
                {m.files.map((file) => (
                  <li key={file.id}>
                    {isVideo(file.mime)
                      ? <video src={address(file)} controls preload="metadata" aria-label={file.name} />
                      : <a href={address(file)} target="_blank" rel="noreferrer"><img src={address(file)} alt={file.name} loading="lazy" /></a>}
                    <a className="ms-file" href={`${address(file)}?download`} download><bdi>{file.name}</bdi> · {size(file.size)}</a>
                  </li>
                ))}
              </ul>
            )}
            <div className="ms-tools">
              {confirm === m.id
                ? <>
                  <button type="button" className="cv-btn cv-btn--danger" onClick={() => remove(m.id)}>{t('blog.admin.deleteSure')}</button>
                  <button type="button" className="cv-btn" onClick={() => setConfirm(null)}>{t('apiTester.cancel')}</button>
                </>
                : <button type="button" className="cv-btn" aria-label={t('mappings.deleteNamed', { name: m.name })} onClick={() => setConfirm(m.id)}>{t('mappings.delete')}</button>}
            </div>
          </li>
        ))}
      </ul>
      {(older || !newest) && (
        <p className="field-actions">
          {!newest && <Link className="field-btn field-btn--light" href="/admin/messages">{t('contact.admin.newest')}</Link>}
          {older && <Link className="field-btn field-btn--light" href={`/admin/messages?before=${older}`}>{t('contact.admin.older')}</Link>}
        </p>
      )}
    </main>
  )
}

export default AdminMessages
