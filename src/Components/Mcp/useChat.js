"use client";

import { useEffect, useMemo, useRef, useState } from 'react'
import { CHAT_FORMATS, FORMAT_TOOL, chatTools, resultForChat } from '../../utils/ai/chatTools'
import { isReadOnly } from '../../utils/mcp/extract'

const MAX_STEPS = 12 // answers for one question: a model must not go round in circles with the money of the site
const failure = (code) => Object.assign(new Error(code), { code })

async function ask(body, signal) {
  let r, data
  try {
    r = await fetch('/api/chat', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal })
    data = await r.json()
  } catch {
    throw failure('network')
  }
  if (!r.ok || data.error) throw failure(data.error ?? 'provider')
  return data
}

const today = () => {
  const d = new Date()
  return [d.getFullYear(), d.getMonth() + 1, d.getDate()].map((n) => String(n).padStart(2, '0')).join('-')
}

/**
 * A conversation about one MCP server. The page runs the tools, one by one, with its own connection to the server.
 * mcp: of useMcpServer
 * onResult(source, args, result, { auto }): puts what a tool gave on the page, @returns {{ rows: number, morePages: boolean|'maybe' }}
 * onFormat(format): the format of the file is chosen
 *
 * entries, to be shown: { id, kind: 'user'|'answer', text } or { id, kind: 'tool', source, args, state, rows?, message?, result? }
 *   state: 'ask' (the user has to agree: decide(true or false)) | 'running' | 'done' | 'failed' | 'refused'
 */
export function useChat({ mcp, onResult, onFormat }) {
  const { server } = mcp
  const [entries, setEntries] = useState([])
  const [error, setError] = useState(null) // { code }
  const history = useRef([]) // the messages as /api/chat wants them. Only added to: some services check it
  const decision = useRef(null)
  const ids = useRef(0)
  const latest = useRef(null)
  latest.current = { onResult, onFormat }
  const { tools, sourceOf, left } = useMemo(() => chatTools(server.sources), [server])

  useEffect(() => () => decision.current?.(false), [])

  const add = (entry) => {
    const id = ++ids.current
    setEntries((all) => [...all, { id, ...entry }])
    return (patch) => setEntries((all) => all.map((e) => (e.id === id ? { ...e, ...patch } : e)))
  }
  const agree = (signal) => new Promise((resolve) => {
    const done = (yes) => { signal.removeEventListener('abort', stopped); decision.current = null; resolve(yes) }
    const stopped = () => done(false)
    signal.addEventListener('abort', stopped)
    decision.current = done
  })

  /** Runs one call. @returns {{ text, error? }} for the AI */
  const run = async ({ name, args }, signal) => {
    if (args === undefined || args === null || typeof args !== 'object') return { text: 'The arguments are not valid JSON.', error: true }
    if (name === FORMAT_TOOL) {
      if (!CHAT_FORMATS.includes(args.format)) return { text: `Unknown format. Use one of: ${CHAT_FORMATS.join(', ')}.`, error: true }
      latest.current.onFormat(args.format)
      return { text: 'The format is chosen. The person now has to click to create the file.' }
    }
    const source = sourceOf.get(name)
    if (!source) return { text: 'There is no such tool.', error: true }
    const careful = !isReadOnly(source.tool)
    const update = add({ kind: 'tool', source, args, state: careful ? 'ask' : 'running' })
    if (careful) {
      if (!(await agree(signal))) {
        update({ state: 'refused' })
        return { text: 'The person refused to run this tool.', error: true }
      }
      update({ state: 'running' })
    }
    try {
      const result = await mcp.call(source, args, signal)
      signal.throwIfAborted()
      const { rows, morePages } = latest.current.onResult(source, args, result, { auto: true })
      update({ state: 'done', rows, result })
      return { text: resultForChat(result, { morePages }) }
    } catch (e) {
      const message = e.message && e.message !== e.code ? String(e.message) : ''
      update({ state: 'failed', message })
      // the server wants to know who asks: the page shows how to sign in
      if (e.code === 'auth') throw e
      return { text: `The tool failed (${e.code ?? 'error'}). ${message}`.slice(0, 4000), error: true }
    }
  }

  /** Goes on until the AI has nothing more to run. */
  const go = async () => {
    const controller = mcp.start('chat')
    const { signal } = controller
    setError(null)
    try {
      for (let step = 0; ; step++) {
        if (step === MAX_STEPS) throw failure('tooManySteps')
        const { raw, text, calls } = await ask({ messages: history.current, tools }, signal)
        signal.throwIfAborted()
        history.current.push({ role: 'assistant', raw })
        if (text.trim()) add({ kind: 'answer', text: text.trim() })
        if (calls.length === 0) return
        // each call must get a result, whatever happens, or the conversation can't go on
        const results = calls.map(({ id, name }) => ({ id, name, text: 'Not run: the person stopped.', error: true }))
        history.current.push({ role: 'tool', results })
        for (const [i, call] of calls.entries()) {
          signal.throwIfAborted()
          Object.assign(results[i], { error: undefined }, await run(call, signal))
        }
        signal.throwIfAborted()
      }
    } catch (e) {
      if (signal.aborted) return
      if (e.code === 'auth') mcp.fail({ error: e, step: 'run' })
      else setError({ code: e.code ?? 'provider' })
    } finally {
      mcp.finish(controller)
    }
  }

  const send = (text) => {
    // the date goes with the question: "this month" means nothing to a model
    history.current.push({ role: 'user', text: `[Today: ${today()}]\n${text}` })
    add({ kind: 'user', text })
    return go()
  }
  const clear = () => { history.current = []; setEntries([]); setError(null) }

  return { entries, error, send, retry: go, clear, decide: (yes) => decision.current?.(yes), left }
}
