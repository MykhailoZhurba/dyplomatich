import { describe, expect, it } from 'vitest'
import { buildMap, createGame, scCount, validateOrder, type MapDef } from '../core'
import { stateWith, testMap } from '../core/testkit'
import europeDef from '../../maps/europe/map.json'
import { easyBot, mediumBot, playBotGame, type Bot } from './index'

const europe = buildMap(europeDef as MapDef)

describe('mediumBot', () => {
  it('gives every own unit one valid order on the first move', () => {
    const state = createGame(europe)
    const byId = new Map(state.units.map((u) => [u.id, u]))
    for (const power of europe.powers) {
      const out = mediumBot.decide({ map: europe, power, state, seed: 11 })
      if (out.phase !== 'move') throw new Error('очікувався хід')
      const own = state.units.filter((u) => u.owner === power).map((u) => u.id).sort()
      expect(out.orders.map((o) => o.unit).sort()).toEqual(own)
      for (const o of out.orders) expect(validateOrder(europe, byId.get(o.unit)!, o, byId)).toBeNull()
    }
  })

  it('supports a friendly attack on an occupied province instead of idling', () => {
    // p4 (ЦС Q) зайнятий; і p3, і хаб p0 межують із p4, тож один атакує, а другий підтримує
    const state = stateWith([['a', 'P', 'army', 'p3'], ['b', 'P', 'army', 'p0'], ['q', 'Q', 'army', 'p4']])
    const out = mediumBot.decide({ map: testMap, power: 'P', state, seed: 2 })
    if (out.phase !== 'move') throw new Error('очікувався хід')
    const attack = out.orders.find((o) => o.type === 'move')
    const support = out.orders.find((o) => o.type === 'supportMove')
    expect(attack).toBeDefined()
    expect(support).toBeDefined()
    expect(support?.type === 'supportMove' && support.target).toBe(attack?.unit)
  })

  it('does not throw a lone unit at a defended supply centre and keeps the one it stands on', () => {
    const state = stateWith([['a', 'P', 'army', 'p6'], ['q', 'Q', 'army', 'p5']])
    for (let seed = 0; seed < 10; seed++) {
      const out = mediumBot.decide({ map: testMap, power: 'P', state, seed })
      if (out.phase !== 'move') throw new Error('очікувався хід')
      expect(out.orders).toEqual([{ type: 'hold', unit: 'a' }])
    }
  })

  it('disbands the unit that is farthest from any target', () => {
    const form = stateWith(
      [['near', 'P', 'army', 'p6'], ['far', 'P', 'army', 'p1']],
      { phase: 'form', scSnapshot: { P: 1, Q: 2, R: 1 }, owners: { p1: 'P', p2: 'P', p4: 'Q', p5: 'Q', p6: null, r1: 'R' } }
    )
    const out = mediumBot.decide({ map: testMap, power: 'P', state: form, seed: 4 })
    if (out.phase !== 'form') throw new Error('очікувався ФОРМ')
    expect(out.disbands).toEqual(['far'])
  })

  it('beats the beginner bot: more supply centres on average over many games', () => {
    const seeds = [1, 2, 3]
    let medium = 0
    let easy = 0
    let easySlots = 0
    let mediumSlots = 0
    let invalid = 0
    for (const power of europe.powers) {
      for (const seed of seeds) {
        const botOf = (p: string): Bot => (p === power ? mediumBot : easyBot)
        const res = playBotGame(europe, botOf, { seed, maxTurns: 40 })
        invalid += res.invalidOrders
        for (const p of europe.powers) {
          const n = scCount(europe, res.state.owners, p)
          if (p === power) {
            medium += n
            mediumSlots++
          } else {
            easy += n
            easySlots++
          }
        }
      }
    }
    expect(invalid).toBe(0)
    expect(medium / mediumSlots).toBeGreaterThan((easy / easySlots) * 1.2)
  })
})
