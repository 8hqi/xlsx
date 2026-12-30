/** @jest-environment jsdom */
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import Compare from './Compare'
import { downloadFitted } from '../../utils/excelExport'

const mockPush = jest.fn()
const mockOpen = jest.fn()
jest.mock('next/navigation', () => ({ useRouter: () => ({ push: mockPush }) }))
jest.mock('@/app/app-state', () => ({ useAppState: () => ({ setIncomingWorkbook: mockOpen }) }))
jest.mock('react-i18next', () => {
  const t = (key, vars) => (vars?.count === undefined ? key : `${key}:${vars.count}`)
  return { useTranslation: () => ({ t }) }
})
jest.mock('../../utils/readFile', () => ({ readSpreadsheet: jest.fn() }))
jest.mock('../../utils/excelExport', () => ({ downloadFitted: jest.fn() }))

let root
let box
const button = (text) => [...box.querySelectorAll('button')].find((b) => b.textContent.includes(text))
const click = (element) => act(() => element.click())

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  box = document.body.appendChild(document.createElement('div'))
  root = createRoot(box)
  act(() => root.render(<Compare />))
  click(button('compare.sample'))
})
afterEach(() => {
  act(() => root.unmount())
  box.remove()
  jest.clearAllMocks()
})

const counts = () => [...box.querySelectorAll('[role=tab]')].map((tab) => tab.querySelector('.cmp-count').textContent)

test('compares the sample files with the suggested key', () => {
  expect([...box.querySelectorAll('fieldset:first-of-type :checked')].map((c) => c.closest('label').textContent)).toEqual(['id'])
  expect(counts()).toEqual(['2', '1', '2'])
  expect(box.textContent).toContain('compare.result.unchanged:2')
  click(button('compare.result.changed'))
  expect([...box.querySelectorAll('del')].map((d) => d.textContent)).toEqual([
    'compare.table.old Lyon', 'compare.table.old Free', 'compare.table.old compare.table.empty',
  ])
  expect(box.querySelector('ins').textContent).toBe('compare.table.new Paris')
})

test('swapping exchanges added and removed', () => {
  click(button('compare.swap'))
  expect(counts()).toEqual(['1', '2', '2'])
})

test('ignored columns, no key', () => {
  const check = (name) => [...box.querySelectorAll('label')].filter((l) => l.textContent === name).pop().querySelector('input')
  click(check('email'))
  expect(counts()).toEqual(['2', '1', '1'])
  const key = [...box.querySelectorAll('label')].find((l) => l.textContent === 'id').querySelector('input')
  click(key)
  expect(box.textContent).toContain('compare.key.required')
  expect(box.querySelector('[role=tab]')).toBeNull()
})

test('exports the changes, opens the added and changed rows in the converter', () => {
  click(button('compare.actions.download'))
  const [tables, name] = downloadFitted.mock.calls[0]
  expect(name).toBe('customers-february-changes.xlsx')
  expect(tables.map((table) => [table.name, table.rows.length])).toEqual([
    ['compare.result.added', 2], ['compare.result.removed', 1], ['compare.result.changed', 2],
  ])
  click(button('compare.actions.openJson'))
  const { sheets } = mockOpen.mock.calls[0][0]
  expect(sheets[0].matrix.map((row) => row[0])).toEqual(['id', 6, 2, 4, 7])
  expect(mockPush).toHaveBeenCalledWith('/excel-to-json')
})
