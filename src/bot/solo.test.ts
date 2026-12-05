import { describe, expect, it } from 'vitest'
import { createGame } from '../core'
import { stateWith, testMap } from '../core/testkit'
import { botDecisions } from './index'

describe('botDecisions', () => {
  it('orders every unit of every non-human power and none of the human', () => {
    const state = createGame(testMap)
    const d = botDecisions(testMap, state, ['P'], 'easy', 1)
    const owners = new Set(d.orders.map((o) => state.units.find((u) => u.id === o.unit)?.owner))
    expect(owners).toEqual(new Set(['Q', 'R']))
    expect(d.orders).toHaveLength(2)
  })

  it('skips eliminated powers', () => {
    const state = { ...createGame(testMap), eliminated: ['Q'] }
    const d = botDecisions(testMap, state, ['P'], 'easy', 1)
    expect(d.orders.map((o) => o.unit)).toEqual(['u3'])
  })

  it('collects FORM choices of the bots only', () => {
    const form = stateWith([['a', 'P', 'army', 'p1'], ['b', 'P', 'army', 'p2'], ['c', 'P', 'army', 'p3']], { phase: 'form', scSnapshot: { P: 1, Q: 2, R: 1 } })
    expect(botDecisions(testMap, form, ['P'], 'easy', 4).disbands).toEqual([])
    expect(botDecisions(testMap, form, ['Q'], 'easy', 4).disbands).toHaveLength(2)
  })

  it('refuses an unknown level', () => {
    expect(() => botDecisions(testMap, createGame(testMap), ['P'], 'nightmare' as never, 1)).toThrow()
  })
})
