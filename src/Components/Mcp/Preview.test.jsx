/** @jest-environment jsdom */
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { readFileSync } from 'fs'
import { TextDecoder, TextEncoder } from 'util'
import initSqlJs from 'sql.js'
import { loadSqlite, readAgain, saveBytes } from '../../utils/pickFile'
import { readSqlite } from '../../utils/sqliteFile'
import { readTableFile } from '../../utils/tableFile'
import Write from './Write'

const mockT = (key, values) => (values ? `${key} ${Object.values(values).join(' ')}` : key)
jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: mockT, i18n: { language: 'en' } }) }))
jest.mock('../../utils/pickFile', () => ({
  canWriteFiles: () => true, openFile: jest.fn(), allowWriting: jest.fn(async () => {}), readAgain: jest.fn(), saveBytes: jest.fn(async () => {}), loadSqlite: jest.fn(),
}))
jest.mock('../Converter/MappingsMenu', () => () => null)
jest.mock('./OnlineWrite', () => () => null)
Object.assign(globalThis, { TextDecoder, TextEncoder })
globalThis.IS_REACT_ACT_ENVIRONMENT = true

const text = (s) => new Uint8Array(new TextEncoder().encode(s))
const ITEMS = [{ id: 1, city: 'Fes' }, { id: 2, city: 'Rabat' }, { id: 4, city: 'Agadir' }]
const CSV = 'id,city\n1,Fes\n2,Casablanca\n3,Oujda\n'
const SHARED = { status: 'idle', pending: false, name: '' }
const BASE = { format: 'xlsx', file: null, db: null, fileMode: 'append', dbMode: 'insert', target: 'postgres', createTables: true }
let root, box, disk

const show = (value, items = ITEMS) => act(async () => root.render(<Write items={items} runId={1} baseName="data" value={{ ...BASE, ...value }} shared={SHARED} />))
const wait = (ms = 250) => act(async () => { await new Promise((resolve) => setTimeout(resolve, ms)) })
const csv = (content = CSV) => ({ id: 1, name: 'a.csv', handle: {}, bytes: text(content), info: readTableFile('a.csv', text(content)) })
const plan = () => box.querySelector('.mc-plan')
const counts = () => [...box.querySelectorAll('.mc-plan__counts li')].map((li) => li.textContent.replace('mcp.preview.', ''))
const button = (name) => [...box.querySelectorAll('button')].find((b) => b.textContent.startsWith(name))
const click = (name) => act(async () => { button(name).click() })

beforeEach(() => {
  jest.clearAllMocks()
  disk = null
  readAgain.mockImplementation(async ({ bytes }) => disk ?? bytes)
  saveBytes.mockImplementation(async (_, bytes) => { disk = bytes })
  box = document.body.appendChild(document.createElement('div'))
  root = createRoot(box)
})
afterEach(async () => { await act(async () => root.unmount()); box.remove() })

test('replacing by key: counts, old and new values, a filter, a warning', async () => {
  await show({ kind: 'file', file: csv(), fileMode: 'replace' })
  expect(plan().textContent).toContain('mcp.preview.busy')
  await wait()
  expect(counts()).toEqual(['added 1', 'changed 1', 'removed 1', 'unchanged 1'])
  expect(box.querySelectorAll('.mc-plan tbody tr')).toHaveLength(3)
  expect(box.querySelector('.mc-plan del').textContent).toContain('Casablanca')
  expect(box.querySelector('.mc-plan ins').textContent).toContain('Rabat')
  await click('mcp.preview.show.removed')
  expect(button('mcp.preview.show.removed').getAttribute('aria-pressed')).toBe('true')
  expect(box.querySelector('.mc-plan tbody').textContent).toContain('Oujda')
  expect(box.querySelectorAll('.mc-plan tbody tr')).toHaveLength(1)
})

test('a large share of the rows is a warning, and does not block', async () => {
  await show({ kind: 'file', file: csv('id,city\n7,a\n8,b\n9,c\n'), fileMode: 'replace' })
  await wait()
  expect(plan().textContent).toContain('mcp.preview.heavy 100')
  expect(button('mcp.write.actions.replace').disabled).toBe(false)
})

test('nothing to change is said', async () => {
  await show({ kind: 'file', file: csv(), fileMode: 'new' }, ITEMS.slice(0, 2))
  await wait()
  expect(plan().textContent).toContain('mcp.preview.nothing')
  expect(counts()).toEqual(['left 2'])
  expect(box.querySelector('.mc-plan table')).toBeNull()
})

test('a file changed since the preview is not written: the preview is made again first', async () => {
  const file = csv()
  await show({ kind: 'file', file, fileMode: 'new' })
  await wait()
  expect(counts()).toEqual(['added 1', 'left 2'])
  disk = text(`${CSV}4,Agadir\n`)
  await click('mcp.write.actions.new')
  await wait()
  expect(saveBytes).not.toHaveBeenCalled()
  expect(box.querySelector('[role=alert]').textContent).toContain('mcp.preview.stale')
  expect(counts()).toEqual(['left 3'])

  // what it shows now can be written
  await click('mcp.write.actions.new')
  expect(saveBytes).toHaveBeenCalledTimes(1)
  expect(plan()).toBeNull()
  // our own writing is not a change made by someone else
  await show({ kind: 'file', file, fileMode: 'append' })
  await wait()
  expect(counts()).toEqual(['added 3'])
  await click('mcp.write.actions.append')
  expect(saveBytes).toHaveBeenCalledTimes(2)
  expect(box.querySelector('[role=alert]')).toBeNull()
})

test('SQLite: the same rows are not said to be updated; a refusal is told before', async () => {
  // jsdom has no fetch
  const SQL = await initSqlJs({ wasmBinary: readFileSync(require.resolve('sql.js/dist/sql-wasm-browser.wasm')) })
  loadSqlite.mockResolvedValue(SQL)
  const made = new SQL.Database()
  made.exec("CREATE TABLE t (id INTEGER PRIMARY KEY, city TEXT); INSERT INTO t VALUES (1, 'Fes'), (2, 'Casablanca')")
  const bytes = made.export()
  const db = { id: 1, name: 'a.sqlite', handle: {}, bytes, tables: readSqlite(SQL, bytes), table: 't' }
  await show({ kind: 'sqlite', db, dbMode: 'insert' })
  await wait()
  expect(plan().textContent).toContain('mcp.preview.refused 1')
  expect(plan().textContent).toContain('UNIQUE')
  await show({ kind: 'sqlite', db, dbMode: 'upsert' })
  await wait()
  expect(counts()).toEqual(['added 1', 'changed 1', 'unchanged 1'])
  await click('mcp.write.actions.upsert')
  expect(box.querySelector('.mc-done').textContent).toContain('mcp.write.updated 1')
  expect(box.querySelector('.mc-done').textContent).toContain('mcp.preview.unchanged 1')
})

test('no preview for a script, nor without a destination', async () => {
  await show({ kind: 'script' })
  await wait()
  expect(plan()).toBeNull()
  await show({ kind: 'file' })
  await wait()
  expect(plan()).toBeNull()
})
