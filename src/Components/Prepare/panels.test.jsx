/** @jest-environment jsdom */
import React, { act, useState } from 'react'
import { createRoot } from 'react-dom/client'
import CleanPanel from './CleanPanel'
import ChecksPanel, { describeCheck } from './ChecksPanel'
import { applySteps } from '../../utils/clean'
import { newCheck, runChecks } from '../../utils/checks'
import { makeColumns } from '../../utils/table'

const mockT = (key, vars) => (vars ? `${key} ${JSON.stringify(vars)}` : key)
const mockI18n = { language: 'en' }
jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: mockT, i18n: mockI18n }) }))

globalThis.IS_REACT_ACT_ENVIRONMENT = true
const base = { columns: makeColumns(['name', 'email']), rows: [['ali ben', 'a@x.ma'], ['sara id', 'oops'], ['omar h', 'o@x.ma'], ['lina k', 'l@x.ma'], ['yan z', 'y@x.ma']] }

let root
let host
let state
const render = (ui) => {
  host = document.body.appendChild(document.createElement('div'))
  root = createRoot(host)
  act(() => root.render(ui))
}
afterEach(() => { act(() => root.unmount()); host.remove() })

const button = (text) => [...host.querySelectorAll('button')].find((b) => b.textContent.includes(text) || b.getAttribute('aria-label')?.includes(text))
const click = (el) => act(() => el.click())
const type = (el, value) => {
  act(() => {
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), 'value').set.call(el, value)
    el.dispatchEvent(new Event(el.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true }))
  })
  if (el.tagName !== 'SELECT') act(() => { el.dispatchEvent(new FocusEvent('focusout', { bubbles: true })) })
}

const Clean = () => {
  const [steps, setSteps] = useState([])
  const out = applySteps(base, steps)
  state = { steps, out }
  return <CleanPanel columns={out.columns} baseColumns={base.columns} steps={steps} report={out.report} onChange={setSteps} />
}

test('add a split, name a column, use it in a later step, reorder and remove', () => {
  render(<Clean />)
  click(button('clean.add'))
  click(button('clean.types.split.title'))
  expect(document.activeElement.dataset.item).toBe(state.steps[0].id)
  expect(host.textContent).toContain('clean.chooseFirst')
  type(host.querySelector('.pp-options select'), 'name')
  type(host.querySelector('.pp-parts input'), 'first')
  expect(state.out.columns.map((c) => c.name)).toEqual(['name', 'email', 'first', 'name 2'])
  expect(host.textContent).toContain('clean.result.split {"count":5}')

  click(button('clean.add'))
  click(button('clean.types.case.title'))
  const first = [...host.querySelectorAll('.pp-columns__list .pp-check')].find((l) => l.textContent === 'first')
  click(first.querySelector('input'))
  expect(state.out.rows[0]).toEqual(['ali ben', 'a@x.ma', 'Ali', 'ben'])

  // before the split, the column does not exist yet: said, and nothing is changed
  click(button('converter.keys.moveUp: clean.types.case.title'))
  expect(state.steps.map((s) => s.type)).toEqual(['case', 'split'])
  expect(host.textContent).toContain('clean.missing {"count":1,"names":"first"}')
  expect(host.textContent).toContain('clean.notInFile {"name":"first"}')

  click(button('clean.remove: clean.types.case.title'))
  expect(state.steps.map((s) => s.type)).toEqual(['split'])
  expect(document.activeElement).toBe(button('clean.add'))
  click(host.querySelector('.pp-item__name input'))
  expect(state.out.columns).toBe(base.columns)
})

test('every step and its options can be shown', () => {
  render(<Clean />)
  for (const kind of ['trim', 'case', 'replace', 'fillDown', 'date', 'phone', 'split', 'dedupe', 'mask']) {
    click(button('clean.add'))
    click(button(`clean.types.${kind}.title`))
    // items also carry the title: the one just added is the last
    expect(state.steps.at(-1).type).toBe(kind)
  }
  expect(host.textContent).toContain('Morocco')
  // a mask on a column that is gone is announced
  const labels = [...host.querySelectorAll('input, select, textarea')].filter((el) => !el.closest('label') && !el.getAttribute('aria-label'))
  expect(labels).toEqual([])
})

const Checks = ({ onDownload }) => {
  const [checks, setChecks] = useState([])
  const [only, setOnly] = useState(false)
  const result = runChecks(base, checks)
  state = { checks, only }
  return <ChecksPanel {...base} checks={checks} result={result} onChange={setChecks} onlyProblems={only} onOnlyProblems={setOnly} onDownload={onDownload} />
}

test('take a suggestion, filter, download, add a list', () => {
  const onDownload = jest.fn()
  render(<Checks onDownload={onDownload} />)
  click(button('checks.types.email.title'))
  expect(state.checks).toMatchObject([{ type: 'email', column: 'email' }])
  expect(host.querySelector('.pp-suggestions')).toBeNull()
  expect(host.querySelector('[role=status]').textContent).toContain('checks.badRows {"count":1,"total":5}')
  click(host.querySelector('.pp-problems input'))
  expect(state.only).toBe(true)
  click(button('checks.download'))
  expect(onDownload).toHaveBeenCalledTimes(1)

  click(button('checks.add'))
  click(button('checks.types.oneOf.title'))
  type(host.querySelectorAll('.pp-item select')[1], 'name')
  expect(host.textContent).toContain('checks.noValues')
  type(host.querySelector('textarea'), ' ali ben \n\nsara id\nali ben')
  expect(state.checks[1].values).toEqual(['ali ben', 'sara id'])
  type(host.querySelector('textarea'), 'x'.repeat(501))
  expect(host.textContent).toContain('checks.tooManyValues')
  expect(state.checks[1].values).toEqual(['ali ben', 'sara id'])
})

test('limits', () => {
  render(<Checks />)
  click(button('checks.add'))
  click(button('checks.types.number.title'))
  const [min, max] = host.querySelectorAll('input[type=number]')
  type(min, '5')
  type(max, '2')
  expect(state.checks[0]).toMatchObject({ min: 5, max: 2 })
  expect(host.textContent).toContain('checks.reversed')
  type(min, '')
  expect(state.checks[0].min).toBeNull()
})

test('describeCheck', () => {
  const say = (kind, options) => describeCheck((k) => k, { ...newCheck(kind, 'a'), ...options })
  expect([say('email'), say('number'), say('number', { min: 0 }), say('date', { to: '2024-01-01' }), say('length', { min: 1, max: 2 })])
    .toEqual(['checks.problem.email', 'checks.problem.number', 'checks.problem.numberMin', 'checks.problem.dateMax', 'checks.problem.lengthRange'])
})
