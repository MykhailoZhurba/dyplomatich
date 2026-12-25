import { describe, expect, it } from 'vitest'
import { buildMap, createGame, scCount, validateOrder, type MapDef } from '../core'
import europeDef from '../../maps/europe/map.json'
import { hardBot, mediumBot, playBotGame, type Bot } from './index'

const europe = buildMap(europeDef as MapDef)

/**
 * Партій на кожну державу. Розкид між партіями великий: на 21 партії (3 на державу) відношення сил скаче від 0,8 до 1,7, а на
 * 400 воно близько 1,14 (заміряно 2026-12-26 на картах до й після виправлення Скагерраку), тож перевіряємо саму перевагу на більшій вибірці.
 */
const SEEDS = 12

describe('hardBot', () => {
  it('gives every own unit one valid order on the first move', () => {
    const state = createGame(europe)
    const byId = new Map(state.units.map((u) => [u.id, u]))
    for (const power of europe.powers) {
      const out = hardBot.decide({ map: europe, power, state, seed: 5 })
      if (out.phase !== 'move') throw new Error('очікувався хід')
      const own = state.units.filter((u) => u.owner === power).map((u) => u.id).sort()
      expect(out.orders.map((o) => o.unit).sort()).toEqual(own)
      for (const o of out.orders) expect(validateOrder(europe, byId.get(o.unit)!, o, byId)).toBeNull()
    }
  })

  it('is deterministic for the same seed', () => {
    const state = createGame(europe)
    const a = hardBot.decide({ map: europe, power: 'GER', state, seed: 9 })
    expect(hardBot.decide({ map: europe, power: 'GER', state, seed: 9 })).toEqual(a)
  })

  it('decides within a reasonable time', () => {
    const state = createGame(europe)
    const t0 = Date.now()
    hardBot.decide({ map: europe, power: 'RUS', state, seed: 1 })
    expect(Date.now() - t0).toBeLessThan(2000)
  })

  it('beats the intermediate bot: more supply centres on average over many games', () => {
    let hard = 0
    let medium = 0
    let hardSlots = 0
    let mediumSlots = 0
    for (const power of europe.powers) {
      for (let seed = 1; seed <= SEEDS; seed++) {
        const res = playBotGame(europe, (p): Bot => (p === power ? hardBot : mediumBot), { seed, maxTurns: 30 })
        expect(res.invalidOrders).toBe(0)
        for (const p of europe.powers) {
          const n = scCount(europe, res.state.owners, p)
          if (p === power) {
            hard += n
            hardSlots++
          } else {
            medium += n
            mediumSlots++
          }
        }
      }
    }
    expect(hard / hardSlots).toBeGreaterThan(medium / mediumSlots)
  }, 120000)
})
