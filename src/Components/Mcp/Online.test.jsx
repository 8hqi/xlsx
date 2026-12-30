/** @jest-environment jsdom */
import React, { act, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { googleSignIn } from '../../utils/mcp/googleSignIn'
import { savedDestination } from '../../utils/mcp/replay'
import Destination, { ONLINE_KINDS } from './Destination'

const mockT = (key, values) => (values ? `${key} ${Object.values(values).join(' ')}` : key)
jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: mockT, i18n: { language: 'en' } }) }))
jest.mock('../../utils/mcp/googleSignIn', () => ({ googleSignIn: jest.fn() }))
jest.mock('../SignedIn', () => ({ useSignedIn: () => true, SignInLink: () => null }))
AbortSignal.timeout ??= () => undefined
globalThis.IS_REACT_ACT_ENVIRONMENT = true

const BOOK = 'spreadsheet-1234'
const columns = [{ name: 'id', type: 'integer', key: true, automatic: false, required: true }]
const LISTED = { tables: [{ schema: 'public', name: 'a', columns }, { schema: 'shop', name: 'a', columns }], schemas: ['public', 'shop'], cut: false }
const reply = (body) => ({ ok: true, status: 200, json: async () => body })
let root, box, value
const Page = ({ start }) => {
  const [state, setState] = useState({ format: 'xlsx', fileMode: 'append', dbMode: 'insert', target: 'postgres', file: null, db: null, online: null, ...start })
  value = state
  return <Destination value={state} onChange={(patch) => setState((s) => ({ ...s, ...patch }))} baseName="list" />
}
const show = (start) => act(async () => root.render(<Page start={start} />))
const click = (text) => act(async () => { [...box.querySelectorAll('button')].find((b) => b.textContent === text).click() })
const type = async (element, text) => act(async () => {
  Object.getOwnPropertyDescriptor(element.tagName === 'SELECT' ? HTMLSelectElement.prototype : HTMLInputElement.prototype, 'value').set.call(element, text)
  element.dispatchEvent(new Event(element.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true }))
})
const connect = async () => {
  for (const [name, text] of [['host', 'db.test'], ['database', 'd'], ['user', 'u'], ['password', 'hunter2']]) await type(box.querySelector(`[data-field=${name}]`), text)
  await click('mcp.online.pg.connect')
}

beforeEach(() => {
  box = document.body.appendChild(document.createElement('div'))
  root = createRoot(box)
  googleSignIn.mockResolvedValue({ token: 'ya29', until: Date.now() + 1000 })
  globalThis.fetch = jest.fn(async (url) => {
    if (url === '/api/online') return reply({ google: true })
    if (url.startsWith('/api/online/postgres/')) return reply(LISTED)
    if (url.includes('/drive/')) return reply({ files: [{ id: BOOK, name: 'Shop' }] })
    if (url.includes('/values/')) return reply({ values: [['id'], [1]] })
    return reply({ properties: { title: 'Shop' }, sheets: ['May', 'June'].map((title, sheetId) => ({ properties: { sheetId, title, gridProperties: { rowCount: 9, columnCount: 1 } } })) })
  })
})
afterEach(async () => { await act(async () => root.unmount()); box.remove() })

test('a recipe finds its table again once connected, and what is saved never holds the connection', async () => {
  await show({ kind: 'postgres', restore: { kind: 'postgres', mode: 'upsert', name: 'a', target: 'shop', table: 'a' } })
  await connect()
  expect(value.online).toMatchObject({ schema: 'shop', name: 'a', mode: 'upsert' })
  expect(value).toMatchObject({ dbMode: 'upsert', restore: null })
  expect(savedDestination(value, { name: 'a', columns: [] }, ONLINE_KINDS)).toEqual({ kind: 'postgres', mode: 'upsert', name: 'a', target: 'shop', table: 'a' })
  expect(JSON.stringify(value)).not.toMatch(/hunter2|db\.test/)
})

test('a table that is gone is not replaced by another one', async () => {
  await show({ kind: 'postgres', restore: { kind: 'postgres', mode: 'erase', target: 'shop', table: 'gone' } })
  await connect()
  expect(value.online).toMatchObject({ isNew: true, schema: 'shop', mode: 'insert' })
})

test('a recipe finds its spreadsheet and its tab again', async () => {
  await show({ kind: 'google', restore: { kind: 'google', mode: 'replace', name: 'Shop', id: BOOK, sheet: 'June' } })
  await click('mcp.online.google.connect')
  expect(value.online).toMatchObject({ spreadsheet: BOOK, tab: 'June', mode: 'replace', columns: [{ name: 'id', type: 'integer' }] })
  expect(savedDestination(value, { name: 'a', columns: [] }, ONLINE_KINDS)).toEqual({ kind: 'google', mode: 'replace', name: 'Shop', id: BOOK, sheet: 'June' })
  expect(JSON.stringify(value)).not.toContain('ya29')
  await type(box.querySelector('.mo select'), '')
  expect(value.online).toMatchObject({ isNew: true, name: 'list' })
})

test('an id made by hand opens nothing', async () => {
  await show({ kind: 'google', restore: { kind: 'google', id: '../../drive/v3/files', name: 'x' } })
  await click('mcp.online.google.connect')
  expect(value.online).toMatchObject({ isNew: true, name: 'x' })
  expect(fetch.mock.calls.some(([url]) => url.includes('..'))).toBe(false)
})

test('leaving an online choice for another gives a valid mode, and coming back finds it again', async () => {
  await show({ kind: 'google' })
  await click('mcp.online.google.connect')
  const pick = (i) => act(async () => { box.querySelectorAll('.mc-kinds input')[i].click() })
  await pick(1)
  expect(value).toMatchObject({ kind: 'sqlite', dbMode: 'insert', online: null })
  await pick(3)
  expect(value.online).toMatchObject({ kind: 'google', isNew: true })
})
