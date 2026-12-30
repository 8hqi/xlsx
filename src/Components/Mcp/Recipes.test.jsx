/** @jest-environment jsdom */
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { TextDecoder, TextEncoder } from 'util'
import { askAccess, findHandle, forgetHandle, keepHandle } from '../../utils/mcp/fileHandles'
import { sendMessage } from '../../utils/mcp/send'
import { openFile, saveBytes } from '../../utils/pickFile'
import Mcp from './Mcp'

const mockT = (key, values) => (values ? `${key} ${Object.values(values).join(' ')}` : key)
let mockSignedIn = true
jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: mockT, i18n: { language: 'en' } }) }))
jest.mock('../../utils/mcp/send', () => ({ sendMessage: jest.fn() }))
jest.mock('../../utils/pickFile', () => ({
  canWriteFiles: () => true, openFile: jest.fn(), newFile: jest.fn(), allowWriting: jest.fn(async () => {}),
  readAgain: jest.fn(async ({ bytes, handle }) => bytes ?? handle.bytes), saveBytes: jest.fn(async () => {}), loadSqlite: jest.fn(),
}))
jest.mock('../../utils/mcp/fileHandles', () => ({ askAccess: jest.fn(), findHandle: jest.fn(), keepHandle: jest.fn(async () => true), forgetHandle: jest.fn(async () => true) }))
jest.mock('../Converter/MappingsMenu', () => () => null)
jest.mock('../SignedIn', () => ({ useSignedIn: () => mockSignedIn, SignInLink: () => <a href="/login">sign in</a> }))
Object.assign(globalThis, { TextDecoder, TextEncoder })
globalThis.IS_REACT_ACT_ENVIRONMENT = true

const URL_ = 'https://mcp.example.com/mcp'
const field = (name) => ({ name, type: 'string', key: false, source: { kind: 'field', path: name } })
const recipe = (extra) => ({
  version: 1, url: URL_, source: { kind: 'tool', name: 'list' }, args: { city: 'Rabat' }, paging: { type: 'cursor', param: 'cursor', path: ['next'] }, maxPages: 5, via: 'browser',
  list: { path: ['rows'] }, table: { name: 'data', rowsFrom: '', columns: [{ ...field('Town'), source: { kind: 'field', path: 'city' } }, field('id')] },
  destination: { kind: 'file', mode: 'append', name: 'book.csv' }, ...extra,
})
const bytes = new TextEncoder().encode('id,Town\n1,Fez\n')
let root, box, saved, tool, replies, refuse
const calls = () => sendMessage.mock.calls.filter(([{ message }]) => message.method === 'tools/call')
const button = (text) => [...box.querySelectorAll('button')].find((b) => b.textContent.includes(text))
const click = (text) => act(async () => { button(text).click() })
/** There is a pause between two pages. */
const clickAndRead = async (label) => {
  await click(label)
  for (let i = 0; i < 40 && text().includes('steps.read '); i++) await act(async () => { await new Promise((done) => setTimeout(done, 25)) })
}
/** The write button waits for the preview of the changes. */
const enabled = async (label) => {
  for (let i = 0; i < 80 && button(label)?.disabled; i++) await act(async () => { await new Promise((done) => setTimeout(done, 25)) })
  expect(button(label).disabled).toBe(false)
}
const text = () => box.textContent
const type = (input, value) => act(async () => {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, value)
  input.dispatchEvent(new Event('input', { bubbles: true }))
})
const show = async (data) => {
  saved = data ? [{ id: 4, name: 'Clients', data, updatedAt: '2026-05-01T10:00:00Z' }] : []
  box = document.body.appendChild(document.createElement('div'))
  root = createRoot(box)
  await act(async () => root.render(<Mcp />))
}

beforeEach(() => {
  jest.clearAllMocks()
  sessionStorage.clear()
  mockSignedIn = true
  refuse = false
  globalThis.CSS ??= { escape: (s) => s }
  tool = { name: 'list', annotations: { readOnlyHint: true }, inputSchema: { type: 'object', properties: { city: { type: 'string' }, cursor: { type: 'string' } } } }
  replies = { undefined: { rows: [{ id: 1, city: 'Rabat' }], next: 'b' }, b: { rows: [{ id: 2, city: 'Rabat' }] } }
  findHandle.mockResolvedValue({ name: 'book.csv', bytes })
  askAccess.mockResolvedValue(true)
  sendMessage.mockImplementation(async ({ message }) => {
    if (refuse) return { status: 401, headers: [], text: '', reply: null }
    const results = {
      'server/discover': { supportedVersions: ['2026-07-28'], capabilities: { tools: {} } },
      'tools/list': { tools: [tool] },
      'tools/call': { content: [{ type: 'text', text: JSON.stringify(replies[message.params?.arguments?.cursor]) }] },
    }
    return { status: 200, headers: [], text: '', reply: { jsonrpc: '2.0', id: message.id, result: results[message.method] } }
  })
  globalThis.fetch = jest.fn(async (url, { method = 'GET', body } = {}) => {
    if (method === 'GET') return { ok: true, status: 200, json: async () => ({ mappings: saved }) }
    if (method === 'DELETE') return { ok: true, status: 200, json: async () => ({}) }
    const { name, data, overwrite } = JSON.parse(body)
    if (saved.some((m) => m.name === name) && !overwrite) return { ok: false, status: 409, json: async () => ({ code: 'nameTaken' }) }
    return { ok: true, status: 201, json: async () => ({ mapping: { id: 9, name, data, updatedAt: '2026-05-02T10:00:00Z' } }) }
  })
})
afterEach(async () => { await act(async () => root.unmount()); box.remove() })

test('one click reads every page and prepares the same file, and writes nothing', async () => {
  await show(recipe())
  await clickAndRead('mcp.recipes.update')
  expect(calls().map(([{ message }]) => message.params.arguments)).toEqual([{ city: 'Rabat' }, { city: 'Rabat', cursor: 'b' }])
  expect(text()).toContain('mcp.recipes.steps.ready Clients')
  expect(saveBytes).not.toHaveBeenCalled()
  await enabled('mcp.write.actions.append')
  await click('mcp.write.actions.append')
  expect(new TextDecoder().decode(saveBytes.mock.calls[0][1]).trim().split(/\r?\n/)).toEqual(['id,Town', '1,Fez', '1,Rabat', '2,Rabat'])
})

test('it waits for the server, and goes on when the connection is made', async () => {
  refuse = true
  await show(recipe())
  await clickAndRead('mcp.recipes.update')
  expect(text()).toContain('mcp.oauth.title')
  expect(text()).toContain('mcp.recipes.steps.waiting Clients')
  refuse = false
  await clickAndRead('mcp.connect')
  expect(text()).toContain('mcp.recipes.steps.ready Clients')
})

test('another address cancels it', async () => {
  refuse = true
  await show(recipe())
  await clickAndRead('mcp.recipes.update')
  refuse = false
  await type(box.querySelector('.at-line__url'), 'https://other.example.com/mcp')
  await click('mcp.connect')
  expect(calls()).toHaveLength(0)
  expect(text()).not.toContain('mcp.recipes.steps')
})

test('stopping it leaves nothing half read', async () => {
  await show(recipe())
  const answer = sendMessage.getMockImplementation()
  sendMessage.mockImplementation((r) => (r.message.params?.arguments?.cursor ? new Promise((_, no) => r.signal.addEventListener('abort', () => no(Object.assign(new Error(), { name: 'AbortError' })))) : answer(r)))
  await click('mcp.recipes.update')
  await act(async () => { await new Promise((done) => setTimeout(done, 150)) })
  await click('apiToExcel.stop')
  expect(text()).toContain('mcp.recipes.steps.stopped Clients')
  expect(box.querySelector('.mc-write')).toBeNull()
})

test('a tool that may change data waits for the agreement', async () => {
  delete tool.annotations
  await show(recipe())
  await clickAndRead('mcp.recipes.update')
  expect(text()).toContain('mcp.recipes.steps.agree Clients list')
  expect(calls()).toHaveLength(0)
  await clickAndRead('mcp.recipes.run')
  expect(calls()).toHaveLength(2)
})

test('what is gone is named', async () => {
  tool.inputSchema.properties = { cursor: { type: 'string' } }
  await show(recipe())
  await clickAndRead('mcp.recipes.update')
  expect(text()).toContain('mcp.recipes.problems.argsGone city')
  expect(calls()).toHaveLength(0)

  tool.inputSchema.properties.city = { type: 'string' }
  replies = { undefined: { rows: [{ id: 1, town: 'Rabat' }] } }
  await clickAndRead('mcp.recipes.update')
  expect(text()).toContain('mcp.recipes.notes.missing Town city')
})

test('when the time to ask about the file has passed, a button asks again', async () => {
  askAccess.mockResolvedValueOnce(false)
  await show(recipe())
  await clickAndRead('mcp.recipes.update')
  expect(text()).toContain('mcp.recipes.steps.open book.csv')
  await click('mcp.recipes.openFile')
  expect(text()).toContain('mcp.recipes.steps.ready')
  await enabled('mcp.write.actions.append')
})

test('on another device the file is chosen again, filled by the recipe, and remembered', async () => {
  findHandle.mockResolvedValue(null)
  const handle = {}
  openFile.mockResolvedValue({ name: 'copy.csv', bytes, handle })
  await show(recipe())
  await clickAndRead('mcp.recipes.update')
  expect(text()).toContain('mcp.recipes.steps.choose book.csv')
  await click('mcp.dest.pick.file')
  expect(keepHandle).toHaveBeenCalledWith(4, 'book.csv', handle)
  await enabled('mcp.write.actions.append')
  await click('mcp.write.actions.append')
  expect(new TextDecoder().decode(saveBytes.mock.calls[0][1])).toContain('2,Rabat')
})

test('saving asks before it replaces, keeps the file on the device, and deleting forgets it', async () => {
  openFile.mockResolvedValue({ name: 'book.csv', bytes, handle: { name: 'book.csv' } })
  await show(recipe())
  await clickAndRead('mcp.recipes.update')
  await click('mcp.recipes.save')
  await act(async () => { box.querySelector('.rc-form').requestSubmit() })
  expect(text()).toContain('mcp.recipes.replaceQuestion Clients')
  await click('mappings.replace')
  const sent = JSON.parse(fetch.mock.calls.at(-1)[1].body)
  expect(sent).toMatchObject({ kind: 'recipe', name: 'Clients', overwrite: true, data: { args: { city: 'Rabat' }, maxPages: 5, paging: { type: 'cursor' }, destination: { mode: 'append', name: 'book.csv' } } })
  expect(keepHandle).toHaveBeenCalledWith(9, 'book.csv', { name: 'book.csv', bytes })

  await act(async () => { box.querySelector('[aria-label="mappings.deleteNamed Clients"]').click() })
  expect(fetch.mock.calls.some(([, o]) => o?.method === 'DELETE')).toBe(false)
  await click('mappings.delete')
  expect(forgetHandle).toHaveBeenCalledWith(9)
})

test('signed out, the offer comes with something to save', async () => {
  mockSignedIn = false
  await show()
  expect(text()).not.toContain('mcp.recipes')
  await type(box.querySelector('.at-line__url'), URL_)
  await click('mcp.connect')
  await click('list')
  await click('mcp.args.run')
  expect(text()).toContain('mcp.recipes.signIn')
  expect(fetch.mock.calls.filter(([url]) => String(url).startsWith('/api/mappings'))).toEqual([])
})

test('a part of the rows only takes the place of the others once the user agrees', async () => {
  await show(recipe({ maxPages: 1, destination: { kind: 'file', mode: 'replace', name: 'book.csv' } }))
  await clickAndRead('mcp.recipes.update')
  expect(text()).toContain('mcp.recipes.notes.partialReplace 1')
  // the preview is ready, and the button still waits
  await act(async () => { await new Promise((done) => setTimeout(done, 400)) })
  expect(button('mcp.write.actions.replace').disabled).toBe(true)
  const check = box.querySelector('.mc-write .cv-check')
  await act(async () => { check.click() })
  await enabled('mcp.write.actions.replace')
  await click('mcp.write.actions.replace')
  expect(new TextDecoder().decode(saveBytes.mock.calls[0][1]).trim().split(/\r?\n/)).toEqual(['id,Town', '1,Rabat'])
})

test('the whole list needs no agreement', async () => {
  await show(recipe({ destination: { kind: 'file', mode: 'replace', name: 'book.csv' } }))
  await clickAndRead('mcp.recipes.update')
  await enabled('mcp.write.actions.replace')
  expect(box.querySelector('.mc-write .cv-check')).toBeNull()
})
