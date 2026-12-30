/** @jest-environment jsdom */
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { TextDecoder, TextEncoder } from 'util'
import { sendMessage } from '../../utils/mcp/send'
import { readSpreadsheet } from '../../utils/readFile'
import ExcelToMcp from './ExcelToMcp'

const mockT = (key, values) => (values ? `${key} ${Object.values(values).join(' ')}` : key)
jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: mockT, i18n: { language: 'en' } }) }))
jest.mock('../../utils/mcp/send', () => ({ sendMessage: jest.fn() }))
jest.mock('../../utils/mcp/runSource', () => ({ ...jest.requireActual('../../utils/mcp/runSource'), PAGE_DELAY: { browser: 0, server: 0 } }))
jest.mock('../../utils/readFile', () => ({ readSpreadsheet: jest.fn() }))
jest.mock('../Converter/Actions', () => ({ baseName: (n) => n, download: jest.fn() }))
jest.mock('../SignedIn', () => ({ useSignedIn: () => false, SignInLink: () => null }))
Object.assign(globalThis, { TextDecoder, TextEncoder })
globalThis.IS_REACT_ACT_ENVIRONMENT = true

const TOOLS = [{ name: 'create', inputSchema: { type: 'object', required: ['title'], properties: { title: { type: 'string' }, note: { type: 'string' } } } }]
const SHEET = { name: 'S', letters: ['A', 'B'], headerRow: 0, matrix: [['title', 'note'], ['A', null], ['B', 'n'], [null, 'x'], ['C', null]] }
let root, box, answer
const calls = () => sendMessage.mock.calls.filter(([{ message }]) => message?.method === 'tools/call').map(([{ message }]) => message.params.arguments)
const button = (text) => [...box.querySelectorAll('button')].find((b) => b.textContent.includes(text))
const click = (text) => act(async () => { button(text).click() })
const type = (element, value) => act(async () => {
  const proto = element.tagName === 'SELECT' ? HTMLSelectElement : HTMLInputElement
  Object.getOwnPropertyDescriptor(proto.prototype, 'value').set.call(element, value)
  element.dispatchEvent(new Event(element.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true }))
})
const agree = () => act(async () => { box.querySelector('.mc-agree input').click() })
const connect = async () => {
  await type(box.querySelector('.at-line__url'), 'https://mcp.example.com/mcp')
  await click('connect')
}

beforeEach(async () => {
  jest.clearAllMocks()
  sessionStorage.clear()
  answer = () => ({ result: { content: [{ type: 'text', text: '{"id":1}' }] } })
  readSpreadsheet.mockResolvedValue([SHEET])
  sendMessage.mockImplementation(async ({ message }) => {
    const reply = message?.method === 'tools/call' ? answer(message.params.arguments) : {
      result: message?.method === 'tools/list' ? { tools: TOOLS } : { supportedVersions: ['2026-07-28'], capabilities: { tools: {} } },
    }
    return { status: 200, headers: [], text: '', reply: { jsonrpc: '2.0', id: message?.id, ...reply } }
  })
  box = document.body.appendChild(document.createElement('div'))
  root = createRoot(box)
  await act(async () => root.render(<ExcelToMcp />))
  await connect()
  await click('create')
  await act(async () => {
    const input = box.querySelector('input[type=file]')
    Object.defineProperty(input, 'files', { value: [new File(['x'], 'book.xlsx')], configurable: true })
    input.dispatchEvent(new Event('change', { bubbles: true }))
  })
})
afterEach(async () => { await act(async () => root.unmount()); box.remove() })

test('nothing goes out before one row was tried and the calls agreed to', async () => {
  expect(box.querySelector('.em-json').textContent).toBe(JSON.stringify({ name: 'create', arguments: { title: 'A' } }, null, 2))
  expect(button('excelToMcp.send.others').disabled).toBe(true)
  expect(box.querySelector('.mc-agree')).toBe(null)
  await click('excelToMcp.send.others')
  expect(calls()).toEqual([])

  await type(box.querySelector('input[type=number]'), '2')
  await click('excelToMcp.try.go')
  expect(calls()).toEqual([{ title: 'B', note: 'n' }])
  expect(box.querySelector('.em-json').textContent).toBe('{"id":1}')
  expect(box.querySelector('.mc-agree').textContent).toBe('excelToMcp.send.agree 2 create mcp.example.com')
  expect(button('excelToMcp.send.others').disabled).toBe(true)
  await agree()
  await click('excelToMcp.send.others')
  // neither the row that was tried nor the one without a title
  await act(async () => { await new Promise((r) => setTimeout(r, 20)) })
  expect(calls().map((a) => a.title)).toEqual(['B', 'A', 'C'])
  expect(box.textContent).toContain('excelToMcp.send.all')
})

test('a refused try keeps the others closed', async () => {
  answer = () => ({ result: { isError: true, content: [{ type: 'text', text: 'No such project' }] } })
  await click('excelToMcp.try.go')
  expect(box.querySelector('[role=alert]').textContent).toContain('No such project')
  expect(button('excelToMcp.send.others').disabled).toBe(true)
})

test('another matching asks for another try, and rows sent before stay sent', async () => {
  await click('excelToMcp.try.go')
  await agree()
  await type(box.querySelectorAll('.em-arg select')[1], 'none')
  expect(button('excelToMcp.send.others').disabled).toBe(true)
  expect(box.querySelector('.em-json').textContent).toContain('"B"')
  await click('excelToMcp.try.go')
  expect(box.querySelector('.mc-agree input').checked).toBe(false)
  expect(calls()).toEqual([{ title: 'A' }, { title: 'B' }])
})

test('connecting again keeps what was sent, and asks to agree again', async () => {
  await click('excelToMcp.try.go')
  await agree()
  await click('mcp.reconnect')
  expect(box.querySelector('.mc-agree input').checked).toBe(false)
  await agree()
  await click('excelToMcp.send.others')
  await act(async () => { await new Promise((r) => setTimeout(r, 20)) })
  expect(calls().map((a) => a.title)).toEqual(['A', 'B', 'C'])
})

test('leaving is warned about until the report is saved', async () => {
  const leave = () => { const e = new Event('beforeunload', { cancelable: true }); window.dispatchEvent(e); return e.defaultPrevented }
  expect(leave()).toBe(false)
  await click('excelToMcp.try.go')
  expect(leave()).toBe(true)
  const link = document.body.appendChild(Object.assign(document.createElement('a'), { href: '/combine' }))
  const follow = () => link.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
  link.addEventListener('click', (e) => e.preventDefault()) // jsdom can't navigate
  window.confirm = jest.fn(() => false)
  follow()
  expect(window.confirm).toHaveBeenCalledTimes(1)
  await click('CSV')
  expect(leave()).toBe(false)
  follow()
  expect(window.confirm).toHaveBeenCalledTimes(1)
  link.remove()
})
