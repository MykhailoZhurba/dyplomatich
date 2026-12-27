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
    expect(ukrainian).toContain('рух без атаки')

    setLang('en')
    const english = renderPanel()
    expect(english).toContain('Support move')
    expect(english).toContain('boost an attack')
    expect(english).toContain('move without attacking')
  })

  it('says what a relocation into an ally’s province depends on', () => {
    const game = createGame(map)
    const unit = game.units.find((u) => u.type === 'army')!
    const to = map.armyAdj[unit.at]!.find((p) => game.units.every((u) => u.at !== p))!
    const ally = { ...game.units.find((u) => u.owner !== unit.owner)!, at: to }
    const render = (units: typeof game.units) => renderToStaticMarkup(createElement(OrderPanel, {
      map, units, unit, order: { type: 'relocate', unit: unit.id, to }, onChange: () => {}, friends: () => true
    }))
    expect(render([unit, ally])).toContain('Стати поруч із ним можна лише мувом')
    expect(render([unit])).not.toContain('Стати поруч із ним можна лише мувом')
  })

  it('shows the hotkey letter on every order button', () => {
    const html = renderPanel()
    for (const key of ['M', 'R', 'S', 'D', 'H']) expect(html).toContain(`<kbd aria-hidden="true">${key}</kbd>`)
    expect(html).not.toContain('<kbd aria-hidden="true">C</kbd>') // армія не конвоює
  })
})
