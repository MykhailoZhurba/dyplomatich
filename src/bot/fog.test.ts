import { describe, expect, it } from 'vitest'
import { acceptAlliance, buildMap, createGame, proposeAlliance, type MapDef } from '../core'
import { stateWith, testMap } from '../core/testkit'
import europeDef from '../../maps/europe/map.json'
import { answerHelp } from './help'
import { easyBot, hardBot, mediumBot, playBotGame, playerState, botDecisions } from './index'

const europe = buildMap(europeDef as MapDef)
const fog = { fog: true }

describe('боти в тумані війни', () => {
  it('playerState із картою ріже чужих юнітів поза зором, без карти лишає як було', () => {
    const s = { ...stateWith([['a', 'P', 'army', 'p1'], ['b', 'Q', 'army', 'p4']]), options: fog }
    expect(playerState(s, 'P', testMap).units.map((u) => u.id)).toEqual(['a'])
    expect(playerState(s, 'P').units).toHaveLength(2)
    expect(playerState({ ...s, options: undefined }, 'P', testMap).units).toHaveLength(2)
  })

  it('botDecisions віддає накази лише для своїх юнітів і не падає в тумані', () => {
    const s = { ...createGame(testMap), options: fog }
    const d = botDecisions(testMap, s, ['P'], 'hard', 3)
    expect(d.orders.every((o) => s.units.find((u) => u.id === o.unit)?.owner !== 'P')).toBe(true)
  })

  it.each([['легкий', easyBot], ['середній', mediumBot], ['складний', hardBot]])('%s бот проходить партію в тумані без хибних наказів', (_, bot) => {
    const res = playBotGame(europe, bot, { seed: 5, maxTurns: 14, options: fog })
    expect(res.invalidOrders).toBe(0)
    expect(res.state.turn).toBeGreaterThan(2)
  })

  it('прохання допомоги: не-союзник у тумані отримує «не союзник», а не мовчазне «ні»', () => {
    const s = { ...stateWith([['a', 'P', 'army', 'p1'], ['b', 'Q', 'army', 'p4']]), options: fog }
    const view = playerState(s, 'Q', testMap)
    expect(answerHelp({ map: testMap, power: 'Q', state: view, seed: 0 }, { from: 'P', unit: 'a', to: 'p2' }, { orders: [], betray: [] }).reply).toBe('notAlly')
  })

  it('прохання допомоги союзника працює: його юніт видно через спільне бачення', () => {
    const allied = acceptAlliance(proposeAlliance({ ...stateWith([['a', 'P', 'army', 'p1'], ['b', 'Q', 'army', 'p5']]), options: fog }, 'P', 'Q'), 'Q', 'P')
    const view = playerState(allied, 'Q', testMap)
    expect(view.units.map((u) => u.id)).toContain('a')
  })
})
