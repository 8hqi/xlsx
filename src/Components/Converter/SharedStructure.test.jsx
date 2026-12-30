/** @jest-environment jsdom */
import React, { StrictMode, act } from 'react'
import { createRoot } from 'react-dom/client'
import { SharedBanner, useSharedStructure } from './SharedStructure'
import ShareLink from './ShareLink'

const mockT = (key, values) => (values?.name ? `${key}:${values.name}` : key)
jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: mockT }) }))
globalThis.IS_REACT_ACT_ENVIRONMENT = true

const TOKEN = 'A'.repeat(43)
const DATA = { shape: [{ id: 'a', kind: 'field', source: ['a'], key: 'a', include: true }], options: {} }
const answer = (status, body = {}) => { global.fetch = jest.fn(async () => ({ status, ok: status < 400, json: async () => body })) }

let root, box, shared
const render = async (element) => {
  box = document.body.appendChild(document.createElement('div'))
  root = createRoot(box)
  await act(async () => root.render(<StrictMode>{element}</StrictMode>))
}
const click = (label) => act(async () => {
  [...box.querySelectorAll('button')].find((b) => b.textContent === label).click()
})
const Page = () => {
  shared = useSharedStructure('json')
  return <SharedBanner shared={shared} />
}

beforeEach(() => sessionStorage.clear())
afterEach(async () => { await act(async () => root.unmount()); box.remove() })

test('without a link nothing is loaded or shown', async () => {
  answer(200)
  window.history.replaceState(null, '', '/json-structure')
  await render(<Page />)
  expect([shared.status, box.textContent]).toEqual(['none', ''])
  expect(fetch).not.toHaveBeenCalled()
})

test('a link is ready, survives a reload, and is forgotten once dismissed', async () => {
  answer(200, { name: 'Orders', kind: 'json', data: DATA })
  window.history.replaceState(null, '', `/json-structure?structure=${TOKEN}`)
  await render(<Page />)
  expect(shared).toMatchObject({ status: 'ready', name: 'Orders', data: DATA, pending: true })
  expect(window.location.search).toBe('')
  expect(box.querySelector('[role=status]').textContent).toContain('share.ready:Orders')

  await act(async () => root.unmount())
  await render(<Page />)
  expect(shared).toMatchObject({ status: 'ready', pending: false })

  await click('mappings.dismiss')
  expect(shared.status).toBe('none')
  expect(sessionStorage).toHaveLength(0)
})

test('a dead link says so; a failed request can be tried again', async () => {
  answer(500)
  window.history.replaceState(null, '', `/json-structure?structure=${TOKEN}`)
  await render(<Page />)
  expect(box.querySelector('[role=alert]').textContent).toContain('share.errors.load')
  answer(404)
  await click('share.retry')
  expect(box.querySelector('[role=alert]').textContent).toContain('share.errors.gone')
  expect(sessionStorage).toHaveLength(0)
})

test('creates the link, then stops sharing after a confirmation', async () => {
  const Item = () => {
    const [token, setToken] = React.useState(null)
    return <ShareLink kind="json" mapping={{ id: 4, name: 'Orders', shareToken: token }} onToken={setToken} onSignedOut={() => {}} />
  }
  answer(201, { shareToken: TOKEN })
  await render(<Item />)
  expect(box.textContent).toContain('share.note')
  await click('share.create')
  expect(fetch).toHaveBeenCalledWith('/api/mappings/4/share', { method: 'POST' })
  const input = box.querySelector('input')
  expect(input.value).toBe(`http://localhost/json-structure?structure=${TOKEN}`)
  expect(document.activeElement).toBe(input)

  answer(200, { shared: false })
  await click('share.stop')
  expect(fetch).not.toHaveBeenCalled()
  expect(document.activeElement.textContent).toBe('apiTester.cancel')
  await click('share.stop')
  expect(fetch).toHaveBeenCalledWith('/api/mappings/4/share', { method: 'DELETE' })
  expect(box.querySelector('input')).toBeNull()
  expect(box.querySelector('[role=status]').textContent).toBe('share.stopped')
})
