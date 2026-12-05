import { describe, expect, it } from 'vitest'
import { applyMovePhase, buildMap, createGame, validateOrder, type GameState, type MapDef } from '../core'
import { stateWith, testMap } from '../core/testkit'
import europeDef from '../../maps/europe/map.json'
import { createRng, distanceToProvinces, easyBot, playBotGame, shuffle } from './index'

const europe = buildMap(europeDef as MapDef)

describe('rng', () => {
  it('gives the same sequence for the same seed', () => {
    const a = createRng(42)
    const b = createRng(42)
    expect([a(), a(), a()]).toEqual([b(), b(), b()])
  })

  it('shuffles without changing the input or losing items', () => {
    const xs = [1, 2, 3, 4, 5]
    const out = shuffle(createRng(1), xs)
    expect(xs).toEqual([1, 2, 3, 4, 5])
    expect([...out].sort()).toEqual(xs)
  })
})

describe('distanceToProvinces', () => {
  it('counts steps to the nearest target and skips unreachable nodes', () => {
    const d = distanceToProvinces(testMap, 'army', new Set(['p3']))
    expect(d.get('p3')).toBe(0)
    expect(d.get('p2')).toBe(1)
    expect(d.get('p0')).toBe(1)
    expect(d.get('sA')).toBeUndefined()
  })
})

describe('easyBot', () => {
  const state = createGame(europe)

  it('gives every own unit exactly one valid order on the first move', () => {
    const byId = new Map(state.units.map((u) => [u.id, u]))
    for (const power of europe.powers) {
      const out = easyBot.decide({ map: europe, power, state, seed: 7 })
      if (out.phase !== 'move') throw new Error('очікувався хід')
      const own = state.units.filter((u) => u.owner === power).map((u) => u.id).sort()
      expect(out.orders.map((o) => o.unit).sort()).toEqual(own)
      for (const o of out.orders) expect(validateOrder(europe, byId.get(o.unit)!, o, byId)).toBeNull()
    }
  })

  it('is deterministic for the same seed', () => {
    const a = easyBot.decide({ map: europe, power: 'FRA', state, seed: 3 })
    const b = easyBot.decide({ map: europe, power: 'FRA', state, seed: 3 })
    expect(a).toEqual(b)
  })

  it('never sends two own units into one province', () => {
    for (let seed = 0; seed < 20; seed++) {
      const out = easyBot.decide({ map: europe, power: 'RUS', state, seed })
      if (out.phase !== 'move') throw new Error('очікувався хід')
      const targets = out.orders.flatMap((o) => (o.type === 'move' ? [o.to.split('/')[0]] : []))
      expect(new Set(targets).size).toBe(targets.length)
    }
  })

  it('returns no input for the paint phase', () => {
    const paint: GameState = { ...state, phase: 'paint' }
    expect(easyBot.decide({ map: europe, power: 'FRA', state: paint, seed: 1 })).toEqual({ phase: 'none' })
  })

  it('disbands exactly the excess units in FORM', () => {
    const form = stateWith(
      [['a', 'P', 'army', 'p1'], ['b', 'P', 'army', 'p2'], ['c', 'P', 'army', 'p3']],
      { phase: 'form', scSnapshot: { P: 1, Q: 2, R: 1 } }
    )
    const out = easyBot.decide({ map: testMap, power: 'P', state: form, seed: 5 })
    if (out.phase !== 'form') throw new Error('очікувався ФОРМ')
    expect(out.disbands).toHaveLength(2)
    expect(out.builds).toHaveLength(0)
  })

  it('builds only on free home supply centres up to the limit', () => {
    const form = stateWith([['a', 'P', 'army', 'p1']], { phase: 'form', scSnapshot: { P: 2, Q: 0, R: 0 } })
    const out = easyBot.decide({ map: testMap, power: 'P', state: form, seed: 5 })
    if (out.phase !== 'form') throw new Error('очікувався ФОРМ')
    expect(out.builds).toHaveLength(1)
    expect(out.builds[0]?.at.split('/')[0]).toBe('p2')
  })

  it('retreats into a free neighbour and never into the attacker province', () => {
    const moved = applyMovePhase(testMap, stateWith([['a', 'P', 'army', 'p1'], ['b', 'P', 'army', 'p2'], ['q1', 'Q', 'army', 'p0']]), [
      { type: 'move', unit: 'a', to: 'p0' }, { type: 'supportMove', unit: 'b', target: 'a' }
    ]).state
    expect(moved.phase).toBe('retreat')
    const out = easyBot.decide({ map: testMap, power: 'Q', state: moved, seed: 9 })
    if (out.phase !== 'retreat') throw new Error('очікувався відступ')
    expect(out.choices.every((c) => c.to.split('/')[0] !== 'p1')).toBe(true)
  })
})

describe('bot vs bot simulation', () => {
  it('plays whole games on the Europe map without invalid orders or engine errors', () => {
    for (let seed = 1; seed <= 6; seed++) {
      const { state, invalidOrders } = playBotGame(europe, easyBot, { seed, maxTurns: 24 })
      expect(invalidOrders).toBe(0)
      expect(state.turn).toBeGreaterThan(1)
      const provinces = state.units.map((u) => u.at.split('/')[0])
      expect(new Set(provinces).size).toBe(provinces.length)
    }
  })
})
