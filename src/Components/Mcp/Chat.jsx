"use client";

import React, { useEffect, useId, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { SignInLink, useSignedIn } from '../SignedIn'
import { useChat } from './useChat'
import './chat.css'

const ToolCall = ({ entry, busy, onDecide, onUse }) => {
  const { t } = useTranslation()
  const { source, args, state, rows, message } = entry
  return (
    <div className={`ch-tool is-${state}`}>
      <p className="ch-tool__head"><strong><bdi>{source.title}</bdi></strong> <span>{state === 'done' ? t('mcp.found.items', { count: rows }) : t(`mcp.chat.states.${state}`)}</span></p>
      {Object.keys(args).length > 0 && (state === 'ask'
        // what is agreed to is shown whole
        ? <pre className="mc-words" dir="ltr" tabIndex={0}>{JSON.stringify(args, null, 2)}</pre>
        : <details><summary>{t('mcp.chat.values')}</summary><pre className="mc-words" dir="ltr" tabIndex={0}>{JSON.stringify(args, null, 2)}</pre></details>)}
      {message && <p className="ax-note" dir="auto">{message.slice(0, 500)}</p>}
      {state === 'ask' && (
        <>
          <p>{t(source.tool.annotations?.readOnlyHint === false ? 'mcp.chat.askWrites' : 'mcp.chat.askUnknown')}</p>
          <div className="mc-actions">
            <button type="button" className="cv-btn cv-btn--small cv-btn--primary" onClick={() => onDecide(true)}>{t('mcp.chat.allow')}</button>
            <button type="button" className="cv-btn cv-btn--small" onClick={() => onDecide(false)}>{t('mcp.chat.refuse')}</button>
          </div>
        </>
      )}
      {state === 'done' && rows > 0 && <button type="button" className="cv-btn cv-btn--small cv-btn--quiet" disabled={busy} onClick={onUse}>{t('mcp.chat.use')}</button>}
    </div>
  )
}

/** Asks for the data in plain words: an AI chooses the tools of the server, the page runs them. */
const Conversation = ({ mcp, name, onResult, onFormat }) => {
  const { t } = useTranslation()
  const id = useId()
  const [text, setText] = useState('')
  const end = useRef(null)
  const { entries, error, send, retry, clear, decide, left } = useChat({ mcp, onResult, onFormat })
  const busy = Boolean(mcp.busy)

  useEffect(() => { end.current?.scrollTo?.({ top: end.current.scrollHeight }) }, [entries, error])

  const submit = () => {
    const question = text.trim()
    if (!question || busy) return
    setText('')
    send(question)
  }

  return (
    <>
      {left > 0 && <p className="ax-note">{t('mcp.chat.left', { count: left })}</p>}
      {(entries.length > 0 || error) && (
        <div className="ch-log" ref={end} role="log" aria-label={t('mcp.chat.title')} tabIndex={0}>
          {entries.map((entry) => (entry.kind === 'tool'
            ? <ToolCall key={entry.id} entry={entry} busy={busy} onDecide={decide} onUse={() => onResult(entry.source, entry.args, entry.result)} />
            : <p key={entry.id} className={`ch-${entry.kind}`} dir="auto">{entry.text}</p>))}
          {mcp.busy === 'chat' && !entries.some((e) => ['ask', 'running'].includes(e.state)) && <p className="ax-note">{t('mcp.chat.thinking')}</p>}
          {error && (
            <div className="cv-banner cv-banner--error" role="alert">
              <p>{t(`mcp.chat.errors.${error.code}`)}</p>
              {error.code === 'signedOut'
                ? <SignInLink className="cv-btn cv-btn--small" />
                : <button type="button" className="cv-btn cv-btn--small" disabled={busy} onClick={retry}>{t('mcp.chat.retry')}</button>}
            </div>
          )}
        </div>
      )}
      <form className="ch-form" onSubmit={(e) => { e.preventDefault(); submit() }}>
        <label className="visually-hidden" htmlFor={`${id}-text`}>{t('mcp.chat.question')}</label>
        <textarea id={`${id}-text`} className="cv-input" rows={2} value={text} maxLength={10000} dir="auto" placeholder={t('mcp.chat.placeholder')}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); submit() } }} />
        {mcp.busy === 'chat'
          ? <button type="button" className="cv-btn" onClick={mcp.stop}>{t('apiToExcel.stop')}</button>
          : <button type="submit" className="cv-btn cv-btn--primary" disabled={busy || !text.trim()}>{t('mcp.chat.send')}</button>}
        {entries.length > 0 && <button type="button" className="cv-btn cv-btn--quiet" disabled={busy} onClick={clear}>{t('mcp.chat.new')}</button>}
      </form>
      <p className="ax-note">{t('mcp.chat.privacy', { name: name })}</p>
    </>
  )
}

const Chat = (props) => {
  const { t } = useTranslation()
  const signedIn = useSignedIn()
  const [name, setName] = useState(null) // of the AI the site pays for; without one there is no chat

  useEffect(() => {
    let gone = false
    const read = async () => {
      const { ai } = await (await fetch('/api/chat')).json()
      if (!gone && ai) setName(ai)
    }
    read().catch(() => {}) // the rest of the page works without it
    return () => { gone = true }
  }, [])

  if (!name || !props.mcp.server.sources.some((s) => s.kind === 'tool')) return null
  return (
    <section className="db-step ch" aria-labelledby="mc-chat">
      <h2 className="db-step__title" id="mc-chat">{t('mcp.chat.title')}</h2>
      <p className="db-step__text">{t('mcp.chat.text')}</p>
      {signedIn ? <Conversation {...props} name={name} /> : <p className="ax-note">{t('mcp.chat.signIn')} <SignInLink /></p>}
    </section>
  )
}

export default Chat
