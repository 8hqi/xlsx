"use client";

import { useCallback, useEffect, useRef, useState } from 'react'
import { buildHeaders, normalizeUrl, requestErrors } from '../../utils/http'
import { performRequest } from '../../utils/sendRequest'
import { createMcpClient } from '../../utils/mcp/client'
import { discoverOauth, finishSignIn, getClient, isSafeUrl, refreshTokens, startSignIn } from '../../utils/mcp/oauth'
import { holdsSecret } from '../../utils/mcp/recipe'
import { callSource, toSources } from '../../utils/mcp/runSource'
import { sendMessage } from '../../utils/mcp/send'
import { awaitReply } from '../../utils/mcp/signInWindow'
import { useSessionState } from '../../utils/useSessionState'
import { useSignedIn } from '../SignedIn'

// credentials are kept in memory only
const NO_AUTH = { type: 'none', token: '', user: '', password: '' }
// an address with a key in it is not stored
const holdsNoSecret = ({ url }) => !holdsSecret(url)
const joinScopes = (...scopes) => [...new Set(scopes.flatMap((s) => (s ?? '').split(' ')).filter(Boolean))].join(' ')

/**
 * The connection to one MCP server: its address, the credentials, signing in, and one thing being done at a time.
 * Drawn by Connection.jsx. storageKey: the address is remembered in the tab under it. onDrop(): the server is gone,
 * with everything that was read from it.
 * @returns see the end of this file. To run something: `const c = start('run')`, `await call(source, args, c.signal)`, `finish(c)`;
 * `fail({ error, step })` shows what went wrong.
 */
export function useMcpServer({ storageKey, onDrop = () => {} }) {
  const signedIn = useSignedIn()
  const [address, setAddress] = useSessionState(storageKey, { url: '', via: 'browser' }, holdsNoSecret)
  const [headerRows, setHeaderRows] = useState([])
  const [auth, setAuth] = useState(NO_AUTH)
  const [urlError, setUrlError] = useState('')
  const [busy, setBusy] = useState(null) // 'connect' | 'signIn' | what start() was given
  const [progress, setProgress] = useState(null)
  const [server, setServer] = useState(null) // { client, name, sources, url, via }
  const [failure, setFailure] = useState(null) // { error, step, url }
  const [oauthClient, setOauthClient] = useState({ id: '', secret: '', needed: false })
  const [signInUrl, setSignInUrl] = useState(null)
  const abort = useRef(null)
  const tokens = useRef(null) // of the OAuth sign in: { url, scope, access, refresh, server, client }
  const registered = useRef(new Map()) // issuer -> client, so as not to register at each sign in
  const connected = useRef(null)
  const urlInput = useRef(null)
  const dropped = useRef(onDrop)
  dropped.current = onDrop
  const via = signedIn ? address.via : 'browser'

  useEffect(() => () => { abort.current?.abort(); connected.current?.close() }, [])

  const start = (what) => {
    abort.current?.abort()
    abort.current = new AbortController()
    setBusy(what)
    setFailure(null)
    setProgress(null)
    return abort.current
  }
  const finish = (controller) => { if (abort.current === controller) { setBusy(null); setSignInUrl(null) } }

  const isCurrent = (controller) => abort.current === controller
  const stop = useCallback(() => abort.current?.abort(), [])
  /** Stops what is running and forgets what it said. */
  const clear = () => { abort.current?.abort(); setBusy(null); setFailure(null) }

  const disconnect = () => {
    connected.current?.close()
    connected.current = null
    setServer(null)
    dropped.current()
  }

  // everything on the page belongs to the previous server, and so does the token
  const setUrl = (url) => {
    abort.current?.abort()
    abort.current = null
    setBusy(null)
    setSignInUrl(null)
    setFailure(null)
    setUrlError('')
    setOauthClient({ id: '', secret: '', needed: false })
    tokens.current = null
    if (server) disconnect()
    setAddress((a) => ({ ...a, url }))
  }

  /** Runs a request; an expired token is renewed once. A 401 means that nothing was run. */
  const withToken = async (work, sentVia, signal) => {
    try {
      return await work()
    } catch (e) {
      const held = tokens.current
      if (e.code !== 'auth' || e.status !== 401 || !held?.refresh) throw e
      try {
        tokens.current = { ...held, ...await refreshTokens(held, (r) => performRequest({ ...r, via: sentVia, signal, redirect: 'error', credentials: 'omit' })) }
      } catch {
        throw e // signing in again will do
      }
      return work()
    }
  }

  /**
   * Connects to the address on screen, or to another one. What was typed for a server is never sent to another.
   * @returns the server, or null when it failed (see failure)
   */
  const connect = async (sentVia = via, { justSignedIn = false, address: given = address.url } = {}) => {
    const error = requestErrors({ method: 'GET', url: given }).url ?? (isSafeUrl(normalizeUrl(given)) ? null : 'https')
    setUrlError(error ?? '')
    if (error) { urlInput.current?.focus(); return null }
    const url = normalizeUrl(given)
    const same = url === normalizeUrl(address.url)
    if (!same) { setHeaderRows([]); setAuth(NO_AUTH); setOauthClient({ id: '', secret: '', needed: false }) }
    const controller = start('connect')
    const { signal } = controller
    if (tokens.current && (tokens.current.url !== url || (same && auth.type !== 'none' && !justSignedIn))) tokens.current = null
    disconnect()
    setAddress({ url, via: sentVia })
    const typed = same ? buildHeaders(headerRows, auth, { hasBody: false }) : {}
    const getHeaders = () => ({ ...typed, ...(tokens.current && { Authorization: `Bearer ${tokens.current.access}` }) })
    const client = createMcpClient({ url, via: sentVia, getHeaders, send: sendMessage })
    try {
      const read = await withToken(async () => {
        const info = await client.connect({ signal })
        const tools = info.tools ? await client.listTools({ signal }) : []
        const resources = info.resources ? await client.listResources({ signal }) : []
        return { info, tools, resources }
      }, sentVia, signal)
      if (signal.aborted) return null
      connected.current = client
      const next = { client, url, via: sentVia, name: read.info.name, sources: toSources(read.tools, read.resources) }
      setServer(next)
      return next
    } catch (e) {
      client.close()
      // no answer the browser may read (often CORS): the MCP Data Kit server tries once, and keeps the choice
      if (!signal.aborted && sentVia === 'browser' && signedIn && ['network', 'sessionHidden'].includes(e.code)) {
        return connect('server', { justSignedIn, address: url })
      }
      if (!signal.aborted) setFailure({ error: e, step: 'connect', url })
      return null
    } finally {
      finish(controller)
    }
  }

  const signIn = async () => {
    const { error: { challenge = {} }, url } = failure
    // opened during the click, or the browser would block it; the address comes later
    const popup = window.open('', '', 'popup,width=520,height=720')
    if (popup) popup.opener = null
    const controller = start('signIn')
    const { signal } = controller
    const send = (r) => performRequest({ ...r, via, signal, redirect: r.method === 'GET' ? 'follow' : 'error', credentials: 'omit' })
    try {
      const scope = challenge.scope && joinScopes(tokens.current?.scope, challenge.scope)
      const found = await discoverOauth({ url, challenge: { ...challenge, ...(scope && { scope }) }, send })
      const client = (!oauthClient.id.trim() && registered.current.get(found.issuer))
        || await getClient({ server: found, origin: window.location.origin, typed: oauthClient, send })
      if (!oauthClient.id.trim()) registered.current.set(found.issuer, client)
      const { url: page, flow } = await startSignIn({ server: found, client, origin: window.location.origin })
      signal.throwIfAborted()
      const reply = awaitReply(flow.state, signal)
      setSignInUrl(page)
      if (popup && !popup.closed) popup.location.replace(page)
      tokens.current = { ...await finishSignIn({ flow, params: await reply, send }), url, scope: found.scope }
      if (signal.aborted) return
      setAuth(NO_AUTH) // the key that was refused
      await connect(via, { justSignedIn: true })
    } catch (e) {
      popup?.close()
      if (signal.aborted) {
        // cancelled: back to the choice, unless something else took over
        if (abort.current === controller) setFailure({ error: { code: 'auth', challenge }, step: 'connect', url })
        return
      }
      if (e.code === 'clientNeeded') {
        setOauthClient((c) => ({ ...c, needed: true }))
        setFailure({ error: { code: 'auth', challenge }, step: 'connect', url })
      } else setFailure({ error: e, step: 'signIn', challenge, url })
    } finally {
      finish(controller)
    }
  }

  /** Runs a source of the server once, with an expired token renewed. */
  const call = (source, args, signal) => withToken(() => callSource(server.client, source, args, signal), server.via, signal)
  const fail = ({ error, step }) => setFailure({ error, step, url: server?.url ?? normalizeUrl(address.url) })

  return {
    signedIn, address, setAddress, setUrl, urlError, urlInput, via, headerRows, setHeaderRows, auth, setAuth,
    server, connect, signIn, oauthClient, setOauthClient, signInUrl,
    busy, progress, setProgress, failure, start, finish, isCurrent, stop, clear, call, fail,
  }
}
