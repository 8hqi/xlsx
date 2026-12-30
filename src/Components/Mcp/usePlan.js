"use client";

import { useEffect, useMemo, useState } from 'react'
import { loadSqlite } from '../../utils/pickFile'
import { planWriting } from '../../utils/mcp/writePlan'

const PAUSE = 150 // ms: not at each key pressed

/**
 * What the writing will change (writePlan.js), worked out by small pieces each time something changes.
 * @param off nothing to tell for now
 * @returns {{ plan, error, busy }} busy: plan is the previous one, or null when it was about another content
 */
export const usePlan = ({ off, kind, target, bytes, table, rows, mode, create }) => {
  const input = useMemo(() => (off ? null : { kind, target, bytes, table, rows, mode, create, loadSqlite }),
    [off, kind, target, bytes, table, rows, mode, create])
  const [last, setLast] = useState(null) // { input, plan } | { input, error }

  useEffect(() => {
    if (!input) return undefined
    const controller = new AbortController()
    const tell = (result) => { if (!controller.signal.aborted) setLast({ input, ...result }) }
    const timer = setTimeout(() => planWriting(input, controller.signal).then((plan) => tell({ plan }), (error) => tell({ error })), PAUSE)
    return () => { clearTimeout(timer); controller.abort() }
  }, [input])

  if (!input) return { plan: null, error: null, busy: false }
  if (last?.input === input) return { plan: last.plan ?? null, error: last.error ?? null, busy: false }
  const near = last?.input.bytes === bytes && last.input.kind === kind && last.input.mode === mode
  return { plan: near ? last.plan ?? null : null, error: null, busy: true }
}
