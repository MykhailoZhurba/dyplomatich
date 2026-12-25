import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, describe, expect, it } from 'vitest'
import { createGame, fogged, type Order, type Unit } from '../core'
import { setLang, unitName } from './i18n'
import { MAPS } from './mapData'
import { UnitList } from './UnitList'
import { groupUnits, orderBrief } from './unitGroups'

const { map } = MAPS.europe!
const game = createGame(map)
const mine = game.units.filter((u) => u.owner === 'FRA')

const render = (units: Unit[], orders?: Record<string, Order>) =>
  renderToStaticMarkup(createElement(UnitList, {
    map, units, powers: map.powers, me: 'FRA', orders, selected: mine[0]!.id,
    canOrder: (u: Unit) => u.owner === 'FRA', onPick: () => {}, pname: (p: string) => p, icon: () => null
  }))

afterEach(() => setLang('uk'))

describe('groupUnits', () => {
  it('ваша держава перша, решта в порядку карти, жоден юніт не губиться', () => {
    const groups = groupUnits(map.powers, game.units, 'FRA')
    expect(groups.map((g) => g.power)).toEqual(['FRA', ...map.powers.filter((p) => p !== 'FRA')])
    expect(groups.flatMap((g) => g.units)).toHaveLength(game.units.length)
  })

  it('держави без видимих юнітів у списку немає', () => {
    expect(groupUnits(map.powers, mine, null).map((g) => g.power)).toEqual(['FRA'])
  })
})

describe('orderBrief', () => {
  const [a, b] = [mine[0]!, mine[1]!]
  it('називає наказ і ціль', () => {
    expect(orderBrief(undefined, game.units, map)).toBe('без наказу')
    expect(orderBrief({ type: 'hold', unit: a.id }, game.units, map)).toBe('Стоїть')
    expect(orderBrief({ type: 'supportHold', unit: a.id, target: b.id }, game.units, map)).toBe(`Сапхолд → ${unitName(b)}`)
  })
  it('сапмув без вибраного юніта лишається просто сапмувом', () => {
    expect(orderBrief({ type: 'supportMove', unit: a.id, target: '' }, game.units, map)).toBe('Сапмув')
  })
})

describe('UnitList', () => {
  it('розгортає лише вашу державу й позначає вибраний юніт', () => {
    const html = render(game.units)
    expect(html.match(/<details[^>]*open/g)).toHaveLength(1)
    expect(html.match(/<details/g)).toHaveLength(map.powers.length)
    expect(html.match(/aria-pressed="true"/g)).toHaveLength(1)
  })

  it('накази показує лише для своїх юнітів, навіть якщо передали чужий', () => {
    const foe = game.units.find((u) => u.owner === 'GER')!
    const html = render(game.units, { [foe.id]: { type: 'convoy', unit: foe.id, army: mine[0]!.id, to: 'london' } })
    expect(html).not.toContain('Конвой')
    expect(html.match(/без наказу/g)).toHaveLength(mine.length)
  })

  it('у тумані війни список має рівно ті юніти, які бачить гравець', () => {
    const fog = createGame(map, undefined, { fog: true })
    const seen = fogged(map, fog, 'FRA').units
    expect(seen.length).toBeLessThan(fog.units.length)
    expect(render(seen).match(/<li>/g)).toHaveLength(seen.length)
  })
})
