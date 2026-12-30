/** @jest-environment jsdom */
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { CATALOG } from '../../utils/mcp/catalog'
import Catalog from './Catalog'

const mockT = (key, values) => (values ? `${key} ${Object.values(values).join(' ')}` : key)
let mockSignedIn = false
jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: mockT }) }))
jest.mock('../SignedIn', () => ({
  useSignedIn: () => mockSignedIn,
  SignInLink: ({ children, ...props }) => <a href="/login" {...props}>{children}</a>,
}))
globalThis.IS_REACT_ACT_ENVIRONMENT = true

const onPick = jest.fn()
const [direct, server] = ['browser', 'server'].map((via) => CATALOG.find((e) => e.via === via))
let root, box
const render = (props) => act(async () => root.render(<Catalog onPick={onPick} {...props} />))
const named = (name) => [...box.querySelectorAll('.mc-catalog__name')].find((e) => e.textContent === name)

beforeEach(() => {
  onPick.mockClear()
  mockSignedIn = false
  box = document.body.appendChild(document.createElement('div'))
  root = createRoot(box)
})
afterEach(async () => { await act(async () => root.unmount()); box.remove() })

test('folded, with every server and its documentation', async () => {
  await render()
  expect(box.querySelector('details').open).toBe(false)
  expect(box.querySelectorAll('.mc-catalog__entry')).toHaveLength(CATALOG.length)
  const links = [...box.querySelectorAll('.mc-catalog__docs')]
  expect(links.map((a) => a.getAttribute('href')).sort()).toEqual(CATALOG.map((e) => e.docs).sort())
  expect(links.every((a) => a.rel === 'noreferrer')).toBe(true)
})

test('picking one gives its address and how to reach it', async () => {
  await render()
  await act(async () => named(direct.name).click())
  expect(onPick).toHaveBeenCalledWith(direct.url, { via: 'browser' })
})

test('a service that refuses browsers asks for an account first', async () => {
  await render()
  expect(named(server.name).tagName).toBe('A')
  expect(named(server.name).closest('li').textContent).toContain('mcp.catalog.needs.account')
  mockSignedIn = true
  await render()
  await act(async () => named(server.name).click())
  expect(onPick).toHaveBeenCalledWith(server.url, { via: 'server' })
  expect(box.textContent).not.toContain('needs.account')
})

test('nothing can be picked while the page is busy', async () => {
  await render({ disabled: true })
  await act(async () => named(direct.name).click())
  expect(onPick).not.toHaveBeenCalled()
})

test('search', async () => {
  await render()
  const type = (value) => act(async () => {
    const input = box.querySelector('input')
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, value)
    input.dispatchEvent(new Event('input', { bubbles: true }))
  })
  await type('stripe')
  expect(box.querySelectorAll('.mc-catalog__entry')).toHaveLength(1)
  await type('zzz')
  expect(box.querySelector('[role=status]').textContent).toBe('mcp.catalog.none')
})
