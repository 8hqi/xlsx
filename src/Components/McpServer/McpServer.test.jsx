/** @jest-environment jsdom */
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import fs from 'fs'
import McpServer, { TOOL_NAMES } from './McpServer'

const mockT = (key, values) => (values ? `${key} ${Object.values(values).join(' ')}` : key)
jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: mockT, i18n: { resolvedLanguage: 'fr' } }) }))
globalThis.IS_REACT_ACT_ENVIRONMENT = true

let root, box
const render = (origin) => act(async () => root.render(<McpServer origin={origin} />))
const copyButton = () => box.querySelector('.ms-address button')

beforeEach(() => {
  box = document.body.appendChild(document.createElement('div'))
  root = createRoot(box)
})
afterEach(async () => { await act(async () => root.unmount()); box.remove() })

test('the address of the site is in every example', async () => {
  await render('https://xlsx.example')
  const texts = [...box.querySelectorAll('pre')].map((e) => e.textContent)
  expect(texts[0]).toBe('https://xlsx.example/api/mcp')
  expect(texts[1]).toBe('claude mcp add --transport http xlsx https://xlsx.example/api/mcp')
  expect(JSON.parse(texts[2]).mcpServers.xlsx).toEqual({ type: 'http', url: 'https://xlsx.example/api/mcp' })
  expect(box.textContent).not.toContain('mcpServer.local')
})

test('says that a site on this computer cannot be reached from outside', async () => {
  await render('http://localhost:3000')
  expect(box.textContent).toContain('mcpServer.local')
})

test('copies the address, and says so when the browser refuses', async () => {
  const writeText = jest.fn(async () => {})
  Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
  await render('https://xlsx.example')
  await act(async () => copyButton().click())
  expect(writeText).toHaveBeenCalledWith('https://xlsx.example/api/mcp')
  expect(box.querySelector('.ms-address [role=status]').textContent).toBe('common.copied')
  Object.defineProperty(navigator, 'clipboard', { value: undefined, configurable: true }) // a page in http
  await act(async () => copyButton().click())
  expect(box.querySelector('.ms-address [role=status]').textContent).toBe('mcpServer.copyFailed')
})

test('presents every tool of the server', () => {
  const source = fs.readFileSync('src/lib/mcpServer/tools.js', 'utf8')
  expect([...source.matchAll(/^\t\tname: "(\w+)",$/gm)].map((m) => m[1])).toEqual(TOOL_NAMES)
})
