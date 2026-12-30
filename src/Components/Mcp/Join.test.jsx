/** @jest-environment jsdom */
import React, { act, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { TextDecoder, TextEncoder } from 'util'
import { openFile } from '../../utils/pickFile'
import Join from './Join'

const mockT = (key, values) => (values ? `${key} ${Object.values(values).join(' ')}` : key)
jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: mockT, i18n: { language: 'en' } }) }))
jest.mock('../../utils/pickFile', () => ({ canWriteFiles: () => true, openFile: jest.fn(), loadSqlite: jest.fn() }))
jest.mock('../SignedIn', () => ({ useSignedIn: () => false, SignInLink: () => null }))
Object.assign(globalThis, { TextDecoder, TextEncoder })
globalThis.IS_REACT_ACT_ENVIRONMENT = true

const CLIENTS = [{ id: 1, name: 'Ada' }, { id: 2, name: 'Bob' }, { id: 3, name: 'Cat' }]
const INVOICES = [{ id: 7, client_id: 1, total: 10 }, { id: 8, client_id: '1', total: 20 }, { id: 9, client_id: 2, total: 30 }]
const tool = (name, annotations) => ({ id: `t:${name}`, kind: 'tool', name, title: name, description: '', tool: { name, annotations, inputSchema: { type: 'object', properties: {} } } })

let root, box, call, given, setItems
const Page = () => {
  const [items, set] = useState(CLIENTS)
  const [busy, setBusy] = useState(null)
  setItems = set
  const mcp = {
    server: { url: 'https://crm.example.com/mcp', name: 'CRM', via: 'browser', sources: [tool('invoices', { readOnlyHint: true }), tool('purge')] },
    busy, progress: null, setProgress: () => {}, call, fail: jest.fn(), stop: () => {}, clear: () => {}, isCurrent: () => true,
    start: (what) => { setBusy(what); return new AbortController() }, finish: () => setBusy(null),
  }
  return <Join items={items} name="clients" mcp={mcp} disabled={Boolean(busy)} onItems={given} />
}
const button = (text) => [...box.querySelectorAll('button')].find((b) => b.textContent.includes(text))
const click = (text) => act(async () => { button(text).click() })
const tick = (element) => act(async () => { element.click() })
const type = (input, value) => act(async () => {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, value)
  input.dispatchEvent(new Event('input', { bubbles: true }))
})
const readInvoices = async () => {
  await click(button('mcp.join.open') ? 'mcp.join.open' : 'mcp.join.another')
  await click('invoices')
  await click('mcp.args.run')
}
const readFile = async (name, text) => {
  openFile.mockResolvedValue({ name, bytes: new TextEncoder().encode(text) })
  await click(button('mcp.join.open') ? 'mcp.join.open' : 'mcp.join.another')
  await tick(box.querySelectorAll('.mc-kinds input')[2])
  await click('mcp.dest.pick.file')
}
const rows = () => given.mock.lastCall[0]

beforeEach(async () => {
  given = jest.fn()
  call = jest.fn(async () => ({ content: [{ type: 'text', text: JSON.stringify(INVOICES) }] }))
  globalThis.CSS ??= { escape: (s) => s }
  box = document.body.appendChild(document.createElement('div'))
  root = createRoot(box)
  await act(async () => root.render(<Page />))
})
afterEach(async () => { await act(async () => root.unmount()); box.remove() })

test('only a button until it is asked for', () => {
  expect(box.querySelectorAll('button, input, select')).toHaveLength(1)
})

test('another tool of the server: counts, names already taken, first match', async () => {
  await readInvoices()
  expect(box.querySelector('.jn-report').textContent).toContain('report.matched 2 3')
  expect(box.querySelector('.jn-report').textContent).toContain('report.several 1')
  expect([...box.querySelectorAll('.jn-name input')].map((i) => i.value)).toEqual(['invoices_id', 'total'])
  expect(given).not.toHaveBeenCalled()
  await click('mcp.join.apply')
  expect(rows()).toEqual([{ ...CLIENTS[0], invoices_id: 7, total: 10 }, { ...CLIENTS[1], invoices_id: 9, total: 30 }, { ...CLIENTS[2], invoices_id: null, total: null }])
  expect(document.activeElement).toBe(button('mcp.join.another'))
})

test('one row per match, without the others, and names checked', async () => {
  await readInvoices()
  await tick(box.querySelectorAll('[name$="several"]')[1])
  await tick([...box.querySelectorAll('.cv-check')].at(-1))
  const total = [...box.querySelectorAll('.jn-name input')][1]
  await type(total, 'NAME')
  expect(button('mcp.join.apply').disabled).toBe(true)
  expect(box.textContent).toContain('mcp.join.names.taken')
  await type(total, 'invoice.total')
  await click('mcp.join.apply')
  expect(rows().map((r) => r.invoice_total)).toEqual([10, 20, 30])
})

test('the matches as a list', async () => {
  await readInvoices()
  await tick(box.querySelectorAll('[name$="several"]')[2])
  await click('mcp.join.apply')
  expect(rows()[0].invoices).toEqual([{ id: 7, total: 10 }, { id: 8, total: 20 }])
})

test('a tool that may change data only runs once the user agrees', async () => {
  await click('mcp.join.open')
  await click('purge')
  expect(button('mcp.args.run').disabled).toBe(true)
  await tick(box.querySelector('.mc-agree input'))
  await click('mcp.args.run')
  expect(call).toHaveBeenCalledTimes(1)
})

test('what fails is said here', async () => {
  call.mockRejectedValue(Object.assign(new Error('Unknown region'), { code: 'toolError' }))
  await readInvoices()
  expect(box.querySelector('[role=alert]').textContent).toContain('Unknown region')
  expect(box.querySelector('.jn-setup')).toBeNull()
})

test('two joins in a row; removing the first takes along the one that needs it', async () => {
  await readInvoices()
  await click('mcp.join.apply')
  await readFile('payments.csv', 'invoice,paid\n7,yes\n9,no\n')
  const [left, right] = box.querySelectorAll('.jn-setup select')
  const pick = (select, value) => act(async () => {
    Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(select, value)
    select.dispatchEvent(new Event('change', { bubbles: true }))
  })
  await pick(left, '["invoices_id"]')
  await pick(right, '["invoice"]')
  await click('mcp.join.apply')
  expect(rows().map((r) => r.paid)).toEqual(['yes', 'no', null])
  await click('mcp.join.remove')
  expect(given.mock.lastCall).toEqual([null])
  expect(box.textContent).toContain('mcp.join.dropped payments')
  expect(box.querySelector('.jn-list')).toBeNull()
})

test('joins are dropped when the rows change', async () => {
  await readInvoices()
  await click('mcp.join.apply')
  await act(async () => setItems([{ id: 1 }]))
  expect(box.querySelector('.jn-list')).toBeNull()
})

test('a file that can’t be read', async () => {
  await readFile('bad.json', '{')
  expect(box.querySelector('[role=alert]').textContent).toBe('mcp.write.errors.unreadable')
})
