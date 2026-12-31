/** @jest-environment jsdom */
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { TextDecoder, TextEncoder } from 'util'
import { sendMessage } from '../../utils/mcp/send'
import { newPdfFile } from '../../utils/pdfFile'
import { newFile, saveBytes } from '../../utils/pickFile'
import Mcp from './Mcp'

const mockT = (key, values) => (values ? `${key} ${Object.values(values).join(' ')}` : key)
jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: mockT, i18n: { language: 'en' } }) }))
jest.mock('../../utils/mcp/send', () => ({ sendMessage: jest.fn() }))
jest.mock('../../utils/pdfFile', () => ({ newPdfFile: jest.fn(async () => ({ bytes: new Uint8Array([1]), cut: 0, unknown: 2 })) }))
jest.mock('../../utils/pickFile', () => ({
  canWriteFiles: () => true, openFile: jest.fn(), newFile: jest.fn(), allowWriting: jest.fn(async () => {}),
  readAgain: jest.fn(async ({ bytes }) => bytes), saveBytes: jest.fn(async () => {}), loadSqlite: jest.fn(),
}))
jest.mock('../Converter/MappingsMenu', () => () => null)
jest.mock('../SignedIn', () => ({ useSignedIn: () => true, SignInLink: () => null }))
Object.assign(globalThis, { TextDecoder, TextEncoder })
globalThis.CSS ??= { escape: (s) => s }
// jsdom doesn't have it
AbortSignal.prototype.throwIfAborted ??= function () { if (this.aborted) throw this.reason }
globalThis.IS_REACT_ACT_ENVIRONMENT = true

const TOOLS = [
  { name: 'list', annotations: { readOnlyHint: true }, inputSchema: { type: 'object', properties: { city: { type: 'string' } } } },
  { name: 'purge', inputSchema: { type: 'object', properties: {} } },
]
const RESULTS = {
  'server/discover': { supportedVersions: ['2026-07-28'], capabilities: { tools: {} } },
  'tools/list': { tools: TOOLS },
  'tools/call': { content: [{ type: 'text', text: '[{"id":1},{"id":2}]' }] },
}
let root, box, answers, asked, aiName = 'OpenAI'
const button = (text) => [...box.querySelectorAll('button')].find((b) => b.textContent.includes(text))
const settle = () => act(() => new Promise((r) => setTimeout(r, 20)))
const click = async (text) => { await act(async () => { button(text).click() }); await settle() }
const type = (element, text) => act(async () => {
  Object.getOwnPropertyDescriptor(Object.getPrototypeOf(element), 'value').set.call(element, text)
  element.dispatchEvent(new Event(element.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true }))
})
const toolCalls = () => sendMessage.mock.calls.filter(([{ message }]) => message?.method === 'tools/call')
const question = async (text) => { await type(box.querySelector('.ch-form textarea'), text); await click('mcp.chat.send') }
const call = (name, args = {}, id = name) => ({ raw: [{ id }], text: '', calls: [{ id, name, args }] })
const say = (text) => ({ raw: [{ text }], text, calls: [] })

beforeEach(async () => {
  jest.clearAllMocks()
  sessionStorage.clear()
  answers = []
  asked = []
  globalThis.fetch = jest.fn(async (url, init) => {
    if (url !== '/api/chat') return { ok: true, status: 200, json: async () => ({}) }
    if (!init) return { ok: true, status: 200, json: async () => ({ ai: aiName }) }
    asked.push(JSON.parse(init.body))
    const next = answers.shift()
    return { ok: !next.error, status: next.error ? 502 : 200, json: async () => next }
  })
  sendMessage.mockImplementation(async ({ message }) => ({ status: 200, headers: [], text: '', reply: { jsonrpc: '2.0', id: message?.id, result: RESULTS[message?.method] } }))
  box = document.body.appendChild(document.createElement('div'))
  root = createRoot(box)
  await act(async () => root.render(<Mcp />))
  await type(box.querySelector('.at-line__url'), 'https://mcp.example.com/mcp')
  await click('mcp.connect')
})
afterEach(async () => { await act(async () => root.unmount()); box.remove() })

test('a question puts the rows on the page, and they are saved as a PDF', async () => {
  expect(box.textContent).toContain('mcp.chat.privacy OpenAI')
  answers = [call('list', { city: 'Rabat' }), call('choose_format', { format: 'pdf' }), say('Two clients.')]
  await question('clients of Rabat as a PDF')
  expect(box.textContent).toContain('Two clients.')
  expect(toolCalls()[0][0].message.params).toMatchObject({ name: 'list', arguments: { city: 'Rabat' } })
  expect(asked[0]).toEqual({ messages: expect.any(Array), tools: expect.any(Array) })
  // only added to, with a result for each call
  expect(asked[2].messages.map((m) => m.role)).toEqual(['user', 'assistant', 'tool', 'assistant', 'tool'])
  expect(asked[2].messages.slice(0, 1)).toEqual(asked[0].messages)
  expect(JSON.parse(asked[1].messages[2].results[0].text)).toMatchObject({ rows: 2 })
  // the form of the tool shows what was run
  expect(box.querySelector('.mc-args input').value).toBe('Rabat')

  newFile.mockResolvedValue({ name: 'list.pdf', handle: null, bytes: new Uint8Array() })
  await click('mcp.dest.make.file')
  expect(newFile.mock.calls[0][0]).toBe('list.pdf')
  for (let i = 0; i < 50 && button('mcp.write.actions.newFile').disabled; i++) await settle()
  await click('mcp.write.actions.newFile')
  expect(newPdfFile.mock.calls[0][0].rows).toEqual([[1], [2]])
  expect(saveBytes).toHaveBeenCalled()
  expect(box.textContent).toContain('mcp.write.unknown 2')
})

test('a tool that may change data waits for the user', async () => {
  answers = [call('purge'), say('Not done.')]
  await question('purge')
  expect(box.textContent).toContain('mcp.chat.askUnknown')
  expect(toolCalls()).toHaveLength(0)
  await click('mcp.chat.refuse')
  expect(toolCalls()).toHaveLength(0)
  expect(asked[1].messages.at(-1).results[0]).toMatchObject({ id: 'purge', error: true })
  answers = [call('purge', {}, 'again'), say('Done.')]
  await question('yes, purge')
  await click('mcp.chat.allow')
  expect(toolCalls()).toHaveLength(1)
})

test('the reply of an action does not take the place of the rows', async () => {
  answers = [call('list'), say('Two.')]
  await question('list')
  sendMessage.mockImplementation(async ({ message }) => ({ status: 200, headers: [], text: '', reply: { jsonrpc: '2.0', id: message.id, result: { content: [{ type: 'text', text: '{"ok":true}' }] } } }))
  answers = [call('purge'), say('Done.')]
  await question('purge')
  await click('mcp.chat.allow')
  expect(box.textContent).toContain('Done.')
  expect(box.querySelector('.mc-found').textContent).toContain('mcp.found.items 2')
})

test('stopping while a tool waits leaves a conversation that can go on', async () => {
  answers = [call('purge')]
  await question('purge')
  await click('apiToExcel.stop')
  answers = [say('Fine.')]
  await question('never mind')
  expect(asked[1].messages.map((m) => m.role)).toEqual(['user', 'assistant', 'tool', 'user'])
  expect(toolCalls()).toHaveLength(0)
  expect(box.textContent).toContain('Fine.')
})

test('what went wrong is said, and trying again does not repeat the question', async () => {
  answers = [{ error: 'busy' }]
  await question('clients')
  expect(box.textContent).toContain('mcp.chat.errors.busy')
  answers = [say('Hello.')]
  await click('mcp.chat.retry')
  expect(asked[1].messages).toHaveLength(1)
  expect(box.textContent).not.toContain('mcp.chat.errors.busy')
})

test('without an AI of the site there is no chat, and the tools still work', async () => {
  await act(async () => root.unmount())
  aiName = null
  root = createRoot(box)
  await act(async () => root.render(<Mcp />))
  await type(box.querySelector('.at-line__url'), 'https://mcp.example.com/mcp')
  await click('mcp.connect')
  aiName = 'OpenAI'
  expect(box.querySelector('.ch')).toBeNull()
  expect(box.textContent).toContain('purge')
})
