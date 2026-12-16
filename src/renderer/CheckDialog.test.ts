import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, describe, expect, it } from 'vitest'
import { stateWith, testMap } from '../core/testkit'
import { CheckDialog } from './CheckDialog'
import { setLang } from './i18n'

afterEach(() => setLang('uk'))

const render = () => {
  const state = stateWith([['a', 'P', 'army', 'p1'], ['b', 'P', 'army', 'p2']])
  return renderToStaticMarkup(createElement(CheckDialog, {
    map: testMap, units: state.units, onSelect: () => {}, onSubmit: () => {}, onClose: () => {},
    warnings: [{ kind: 'noOrder', unit: 'a' }, { kind: 'supportIdle', unit: 'a', other: 'b' }, { kind: 'formBuild', n: 2 }]
  }))
}

describe('діалог перевірки наказів', () => {
  it('показує попередження з назвами юнітів і кнопки «Виправити» та «Здати все одно»', () => {
    const html = render()
    expect(html).toContain('aria-modal="true"')
    expect(html).toContain('Виправити')
    expect(html).toContain('Здати все одно')
    expect(html).toContain('наказу нема')
    expect(html).toContain('Можна збудувати юнітів: 2')
    expect(html).not.toMatch(/\{(unit|other|at|n)\}/)
  })

  it('англійською теж', () => {
    setLang('en')
    const html = render()
    expect(html).toContain('Submit anyway')
    expect(html).toContain('no order')
  })
})
