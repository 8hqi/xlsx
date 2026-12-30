"use client";

import { useEffect, useRef, useState } from 'react'
import { formatPath } from '../../utils/fetchPages'
import { normalizeUrl } from '../../utils/http'
import { askAccess, findHandle, keepHandle } from '../../utils/mcp/fileHandles'
import { cleanRecipe } from '../../utils/mcp/recipe'
import { openSaved, prepareRun, readRecipe, restoredDestination } from '../../utils/mcp/replay'
import { PAGE_DELAY } from '../../utils/mcp/runSource'
import { readAgain } from '../../utils/pickFile'
import { ONLINE_KINDS } from './Destination'

const RUNNING = ['connect', 'agree', 'read']
const hasFile = ({ destination }) => ['file', 'sqlite'].includes(destination.kind)

/**
 * Runs a saved recipe again, up to the write button: it never writes.
 * mcp: of useMcpServer. show: { source({ source, values, errors }), data({ run, result, destination, table }), target(patch) } puts things on the page.
 *
 * replay: { id, name, recipe, step, … } or null. step:
 *   connect  waiting for the server, for as long as signing in takes
 *   agree    the tool may change data: go() runs it
 *   read     the pages are being read
 *   access   the browser asks about the file
 *   file     the file has to be opened (handle: openFile() can do it) or chosen again; error: why it could not be opened
 *   ready    everything is on the page; note: of openSaved, or "kindGone"; partial: the list goes on after the limit of the recipe
 *   stopped
 *   failed   problem: { code, names }, or null when the page already shows what went wrong
 */
export function useReplay({ mcp, show }) {
  const [replay, setReplay] = useState(null)
  const turn = useRef(0) // changes when what is going on no longer matters
  const access = useRef(null) // the answer about the file, asked for during the click on Update
  const { server, address } = mcp

  const update = (patch) => setReplay((r) => r && { ...r, ...patch })
  /** Something else is done with the page. */
  const cancel = () => { turn.current++; setReplay(null) }
  const stop = () => { turn.current++; setReplay((r) => (r && RUNNING.includes(r.step) ? { ...r, step: 'stopped' } : r)) }
  /** The server is left, with what was read from it: a recipe that is not finished starts again with the next one. */
  const dropped = () => { turn.current++; setReplay((r) => (r && RUNNING.includes(r.step) ? { ...r, step: 'connect' } : null)) }

  const start = ({ id, name, data }) => {
    turn.current++
    const recipe = cleanRecipe(data)
    if (!recipe) { setReplay({ id, name, recipe: null, step: 'failed', problem: { code: 'damaged', names: [] } }); return }
    access.current = hasFile(recipe)
      ? findHandle(id, recipe.destination.name).then(async (handle) => ({ handle, granted: handle ? await askAccess(handle) : false }))
      : null
    setReplay({ id, name, recipe, step: 'connect' })
    mcp.connect(mcp.signedIn && recipe.via ? recipe.via : mcp.via, { address: recipe.url })
  }

  const open = async (handle, mine) => {
    try {
      const { destination } = replay.recipe
      const { patch, note } = await openSaved(destination, { name: handle.name, handle, bytes: await readAgain({ handle }) })
      if (mine !== turn.current) return
      show.target(patch)
      update({ step: 'ready', note, error: null })
    } catch (e) {
      if (mine === turn.current) update({ step: 'file', handle, error: e.code ?? 'unreadable' })
    }
  }

  const go = async (agreed = false) => {
    const { recipe } = replay
    const prepared = prepareRun(recipe, server.sources)
    if (prepared.source) show.source(prepared)
    if (prepared.problem) { update({ step: 'failed', problem: prepared.problem }); return }
    if (prepared.careful && !agreed) { update({ step: 'agree', source: prepared.source }); return }

    const mine = ++turn.current
    const controller = mcp.start('pages')
    update({ step: 'read' })
    const { done, run, listGone } = await readRecipe({
      recipe, prepared, call: mcp.call, delayMs: PAGE_DELAY[server.via], signal: controller.signal,
      onProgress: (p) => { if (mcp.isCurrent(controller)) mcp.setProgress(p) },
    })
    mcp.finish(controller)
    if (mine !== turn.current || controller.signal.aborted) return
    // a part of the rows must not take the place of all of them in the file
    if (done.error) {
      if (listGone) {
        show.data({ run, result: null })
        update({ step: 'failed', problem: { code: 'listGone', names: [formatPath(recipe.list.path)] } })
        return
      }
      mcp.fail({ error: done.error.code === 'noList' ? { code: 'noData' } : done.error, step: 'run' })
      // some servers only ask to sign in when a tool is run: it continues after that too
      update(done.error.code === 'auth' ? { step: 'connect' } : { step: 'failed', problem: null })
      return
    }
    update({ partial: ['maxPages', 'maxItems'].includes(done.stopped) })
    const destination = restoredDestination(recipe.destination, ONLINE_KINDS)
    show.data({ run, result: done, destination, table: recipe.table })
    if (!destination) { update({ step: 'ready', note: 'kindGone' }); return }
    if (!hasFile(recipe) || done.items.length === 0) { update({ step: 'ready', note: null }); return }

    update({ step: 'access' })
    const { handle, granted } = await access.current
    if (mine !== turn.current) return
    if (granted) await open(handle, mine)
    else update({ step: 'file', handle, error: null })
  }

  const latest = useRef(go)
  latest.current = go
  // however the connection was made: at once, after signing in, or after another try
  useEffect(() => { if (server && replay?.step === 'connect') latest.current() }, [server]) // eslint-disable-line react-hooks/exhaustive-deps

  const elsewhere = replay?.recipe && normalizeUrl(address.url) !== normalizeUrl(replay.recipe.url)
  useEffect(() => { if (elsewhere) { turn.current++; setReplay(null) } }, [elsewhere])

  /** During a click: the browser asks again about the file. */
  const openFile = async () => {
    const mine = turn.current
    if (await askAccess(replay.handle)) await open(replay.handle, mine)
    else if (mine === turn.current) update({ error: 'denied' })
  }

  /**
   * The user changes the destination. The first file chosen for the recipe is put where the recipe wants it, and remembered.
   * @returns the change to make, or a promise of it (null: not any more)
   */
  const chosen = (patch) => {
    if (!['access', 'file'].includes(replay?.step)) return patch
    const { id, recipe: { destination } } = replay
    const picked = destination.kind === 'file' ? patch.file : patch.db
    if (!picked) {
      if (patch.kind && patch.kind !== destination.kind) { turn.current++; update({ step: 'ready', note: null, error: null }) }
      return patch
    }
    const mine = ++turn.current
    const same = { patch, note: null }
    return (picked.isNew ? Promise.resolve(same) : openSaved(destination, picked).catch(() => same)).then((made) => {
      if (mine !== turn.current) return null
      if (picked.handle) keepHandle(id, destination.name, picked.handle)
      update({ step: 'ready', note: made.note, error: null })
      return made.patch
    })
  }

  return { replay, start, stop, cancel, dropped, go, openFile, chosen }
}
