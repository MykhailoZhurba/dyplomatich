import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, describe, expect, it } from 'vitest'
import { createGame } from '../core'
import { MAPS } from './mapData'
import { setLang } from './i18n'
import { OrderPanel } from './OrderPanel'

const { map } = MAPS.europe!

const renderPanel = () => {
  const game = createGame(map)
  return renderToStaticMarkup(createElement(OrderPanel, {
    map,
    units: game.units,
    unit: game.units[0]!,
    order: undefined,
    onChange: () => {}
  }))
}

afterEach(() => setLang('uk'))

describe('OrderPanel labels', () => {
  it('pairs order jargon with plain-language meanings in both languages', () => {
    const ukrainian = renderPanel()
    expect(ukrainian).toContain('Мув')
    expect(ukrainian).toContain('рух / атака')
    expect(ukrainian).toContain('Сапмув')
    expect(ukrainian).toContain('підсилити атаку')
    expect(ukrainian).toContain('рух; у зайняту може бути атакою')
    expect(ukrainian).not.toContain('без атаки')

    setLang('en')
    const english = renderPanel()
    expect(english).toContain('Support move')
    expect(english).toContain('boost an attack')
    expect(english).toContain('move; may attack if occupied')
    expect(english).not.toContain('without attacking')
  })
})
