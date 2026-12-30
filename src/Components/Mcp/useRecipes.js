"use client";

import { useCallback, useEffect, useState } from 'react'
import { forgetHandle, keepHandle } from '../../utils/mcp/fileHandles'
import { useSignedIn } from '../SignedIn'

const codeOf = async (reply, fallback, known = []) => {
  const { code } = await reply.json().catch(() => ({}))
  return known.includes(code) ? code : fallback
}

/** The recipes of the signed in user, newest first. list: null until they are loaded. */
export function useRecipes() {
  // false too once the server answers that the session has ended
  const [signedIn, setSignedIn] = useState(useSignedIn())
  const [list, setList] = useState(null)
  const [failed, setFailed] = useState(false)

  const load = useCallback(async () => {
    setFailed(false)
    try {
      const r = await fetch('/api/mappings?kind=recipe')
      if (r.status === 401) return setSignedIn(false)
      if (!r.ok) throw new Error()
      setList((await r.json()).mappings)
    } catch {
      setFailed(true)
    }
  }, [])
  useEffect(() => { if (signedIn) load() }, [signedIn, load])

  /**
   * handle: of the file it writes to, kept on this device only.
   * @returns {Promise<{ saved: object } | { code: string }>} code nameTaken: ask, then call again with overwrite
   */
  const save = async (name, data, { overwrite = false, handle = null } = {}) => {
    try {
      const r = await fetch('/api/mappings', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ kind: 'recipe', name, data, overwrite }),
      })
      if (r.status === 401) { setSignedIn(false); return { code: 'signedOut' } }
      if (!r.ok) return { code: await codeOf(r, 'save', ['nameTaken', 'tooLarge', 'tooMany']) }
      const { mapping } = await r.json()
      setList((all) => [mapping, ...(all ?? []).filter((m) => m.id !== mapping.id)])
      const kept = handle ? await keepHandle(mapping.id, mapping.data.destination.name, handle) : await forgetHandle(mapping.id) && false
      return { saved: mapping, kept }
    } catch {
      return { code: 'save' }
    }
  }

  /** @returns whether it is gone */
  const remove = async ({ id }) => {
    try {
      const r = await fetch(`/api/mappings/${id}`, { method: 'DELETE' })
      if (r.status === 401) { setSignedIn(false); return false }
      if (!r.ok && r.status !== 404) return false
      setList((all) => all.filter((m) => m.id !== id))
      await forgetHandle(id)
      return true
    } catch {
      return false
    }
  }

  return { signedIn, list, failed, load, save, remove }
}
