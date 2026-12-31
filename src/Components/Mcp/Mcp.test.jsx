/** @jest-environment jsdom */
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { TextDecoder, TextEncoder } from 'util'
import { sendMessage } from '../../utils/mcp/send'
import { newFile, openFile, saveBytes } from '../../utils/pickFile'
import Mcp from './Mcp'

const mockT = (key, values) => (values ? `${key} ${Object.values(values).join(' ')}` : key)
jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: mockT, i18n: { language: 'en' } }) }))
jest.mock('../../utils/mcp/send', () => ({ sendMessage: jest.fn() }))
jest.mock('../../utils/pickFile', () => ({
  canWriteFiles: () => true, openFile: jest.fn(), newFile: jest.fn(), allowWriting: jest.fn(async () => {}),
  readAgain: jest.fn(async ({ bytes }) => bytes), saveBytes: jest.fn(async () => {}), loadSqlite: jest.fn(),
}))
jest.mock('../Converter/MappingsMenu', () => () => null)
let mockSignedIn = false
jest.mock('../SignedIn', () => ({ useSignedIn: () => mockSignedIn, SignInLink: () => null }))
Object.assign(globalThis, { TextDecoder, TextEncoder })
globalThis.IS_REACT_ACT_ENVIRONMENT = true

const TOOLS = [
  { name: 'list', annotations: { readOnlyHint: true }, inputSchema: { type: 'object', properties: {} } },
  { name: 'purge', inputSchema: { type: 'object', properties: {} } },
]
const ROWS = [{ id: 1, total: 10 }, { id: 2, total: 1.5 }]
const RESULTS = {
  'server/discover': { supportedVersions: ['2026-07-28'], capabilities: { tools: {} } },
  'tools/list': { tools: TOOLS },
  'tools/call': { content: [{ type: 'text', text: JSON.stringify(ROWS) }] },
}
let root, box
const calls = () => sendMessage.mock.calls.filter(([{ message }]) => message.method === 'tools/call')
const button = (text) => [...box.querySelectorAll('button')].find((b) => b.textContent.includes(text))
const click = (text) => act(async () => { button(text).click() })
// the write button waits for the preview of the changes
const write = async (text) => {
  for (let i = 0; i < 50 && button(text).disabled; i++) await act(() => new Promise((r) => setTimeout(r, 20)))
  await click(text)
}
const connect = async () => {
  await act(async () => {
    const url = box.querySelector('.at-line__url')
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(url, 'https://mcp.example.com/mcp')
    url.dispatchEvent(new Event('input', { bubbles: true }))
  })
  await click('mcp.connect')
}

beforeEach(async () => {
  jest.clearAllMocks()
  mockSignedIn = false
  sessionStorage.clear()
  globalThis.CSS ??= { escape: (s) => s }
  sendMessage.mockImplementation(async ({ message }) => ({
    status: 200, headers: [], text: '', reply: { jsonrpc: '2.0', id: message.id, result: RESULTS[message.method] },
  }))
  box = document.body.appendChild(document.createElement('div'))
  root = createRoot(box)
  await act(async () => root.render(<Mcp />))
  await connect()
})
afterEach(async () => { await act(async () => root.unmount()); box.remove() })

test('a tool that may change data only runs once the user agrees', async () => {
  await click('purge')
  expect(button('mcp.args.run').disabled).toBe(true)
  await act(async () => { box.querySelector('.mc-agree input').click() })
  await click('mcp.args.run')
  expect(calls()).toHaveLength(1)
})

test('rows go into the chosen file, and another destination can be chosen afterwards', async () => {
  const bytes = new TextEncoder().encode('ID,Total\n1,10\n')
  openFile.mockResolvedValue({ name: 'book.csv', handle: {}, bytes })
  await click('list')
  await click('mcp.args.run')
  await click('mcp.dest.pick.file')
  await write('mcp.write.actions.append')
  // a whole number in the file doesn't turn 1.5 into nothing
  expect(new TextDecoder().decode(saveBytes.mock.calls[0][1]).trim().split(/\r?\n/)).toEqual(['ID,Total', '1,10', '1,10', '2,1.5'])
  expect(button('mcp.write.actions.append').disabled).toBe(true)

  await act(async () => { box.querySelectorAll('.mc-kinds input')[1].click() })
  expect(box.textContent).toContain('mcp.write.problems.noTarget')
  expect(box.textContent).not.toContain('mcp.write.done')
})

test('a new file', async () => {
  newFile.mockResolvedValue({ name: 'list.xlsx', handle: null, bytes: new Uint8Array() })
  await click('list')
  await click('mcp.args.run')
  await click('mcp.dest.make.file')
  await write('mcp.write.actions.newFile')
  expect(box.textContent).toContain('mcp.write.downloaded list.xlsx')
})

test('a server the browser may not call is reached from the MCP Data Kit server, once signed in', async () => {
  mockSignedIn = true
  await act(async () => root.render(<Mcp />))
  const answer = sendMessage.getMockImplementation()
  sendMessage.mockImplementation(async (request) => {
    if (request.via === 'browser') throw Object.assign(new Error('network'), { code: 'network' })
    return answer(request)
  })
  sendMessage.mockClear()
  await click('mcp.reconnect')
  const vias = sendMessage.mock.calls.map(([{ via }]) => via)
  expect(vias[0]).toBe('browser')
  expect(vias.at(-1)).toBe('server')
  expect(box.textContent).not.toContain('apiTester.failure.network')
  expect(box.querySelector('.at-via .is-on').textContent).toBe('apiTester.via.server')
})

test('signed out, the failure offers to sign in instead', async () => {
  sendMessage.mockImplementation(async () => { throw Object.assign(new Error('network'), { code: 'network' }) })
  sendMessage.mockClear()
  await click('mcp.reconnect')
  expect(sendMessage.mock.calls.every(([{ via }]) => via === 'browser')).toBe(true)
  expect(box.textContent).toContain('apiTester.failure.network')
})
