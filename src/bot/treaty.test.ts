import { describe, expect, it } from 'vitest'
import { acceptTreaty, proposeTreaty, provOf, type Clause, type GameState } from '../core'
import { stateWith, testMap } from '../core/testkit'
import { applyBotDiplomacy, decideTreatyActions, easyBot, EASY_STYLE, hardBot, MEDIUM_STYLE, mediumBot, playerState, treatyBlock } from './index'

const NA = (until: number): Clause => ({ t: 'nonAggression', until })
const proposed = (s: GameState, from: string, to: string): GameState => proposeTreaty(testMap, s, from, to, [NA(9)])
const input = (state: GameState, power: string, seed = 1) => ({ map: testMap, power, state, seed })
const base = (): GameState => stateWith([['p', 'P', 'army', 'p3'], ['q', 'Q', 'army', 'p4'], ['r', 'R', 'army', 'r1']])

describe('боти й договори', () => {
  it('приймає пропозицію від співрозмірної держави й відхиляє від надсильної', () => {
    expect(decideTreatyActions(input(proposed(base(), 'Q', 'P'), 'P'), MEDIUM_STYLE, () => 0)).toEqual([{ action: 'accept', id: 1 }])
    const owners = { ...base().owners, ...Object.fromEntries(Object.values(testMap.provinces).filter((x) => x.supplyCenter).map((x) => [x.id, 'Q'])) }
    const strong = proposed({ ...base(), owners }, 'Q', 'P')
    expect(decideTreatyActions(input(strong, 'P'), MEDIUM_STYLE, () => 0)).toEqual([{ action: 'decline', id: 1 }])
  })

  it('відхиляє, якщо кидок невдалий, і не відповідає на власні пропозиції', () => {
    expect(decideTreatyActions(input(proposed(base(), 'Q', 'P'), 'P'), EASY_STYLE, () => 0.99)).toEqual([{ action: 'decline', id: 1 }])
    expect(decideTreatyActions(input(proposed(base(), 'P', 'Q'), 'P'), MEDIUM_STYLE, () => 0)).toEqual([])
  })

  it('applyBotDiplomacy відповідає на пропозицію договору: вона не лишається висіти', () => {
    const talk = applyBotDiplomacy(testMap, proposed(base(), 'Q', 'P'), new Map([['P', 'medium' as const]]), 7, () => false)
    expect((talk.state.treaties ?? []).every((t) => t.status === 'active')).toBe(true)
  })

  const signed = (): GameState => {
    const s = proposed(base(), 'Q', 'P')
    return acceptTreaty(s, 'P', 1)
  }

  it('treatyBlock забороняє землі й юніти партнера, поки діє ненапад, крім зрадженого', () => {
    const s = signed()
    const block = treatyBlock(s, 'P')
    expect(block('p4')).toBe(true) // юніт і ТЦК партнера
    expect(block('p5')).toBe(true) // порожня земля партнера
    expect(block('p0')).toBe(false)
    expect(block('r1')).toBe(false)
    expect(treatyBlock(s, 'P', ['Q'])('p4')).toBe(false)
    expect(treatyBlock({ ...s, turn: 10 }, 'P')('p4')).toBe(false)
    expect(treatyBlock(base(), 'P')('p4')).toBe(false)
  })

  it('боти не заходять на землі партнера з ненападом, без договору заходять', () => {
    const state = stateWith([['a', 'P', 'army', 'p3'], ['b', 'P', 'army', 'p0'], ['q', 'Q', 'army', 'p4']])
    const withTreaty = acceptTreaty(proposed(state, 'Q', 'P'), 'P', 1)
    let attackedWithout = false
    for (const bot of [easyBot, mediumBot, hardBot]) {
      for (let seed = 0; seed < 12; seed++) {
        const out = bot.decide(input(playerState(withTreaty, 'P'), 'P', seed))
        if (out.phase !== 'move') throw new Error('очікувався хід')
        for (const o of out.orders) {
          if (o.type === 'move' || o.type === 'relocate') {
            expect(['p4', 'p5']).not.toContain(provOf(o.to))
          }
        }
        const free = bot.decide(input(state, 'P', seed))
        if (free.phase === 'move' && free.orders.some((o) => o.type === 'move' && provOf(o.to) === 'p4')) attackedWithout = true
      }
    }
    expect(attackedWithout).toBe(true)
  })
})

describe('вигляд гравця', () => {
  it('ховає чужі таємні договори, оголошені лишає, лічильник id не віддає', () => {
    const s0 = acceptTreaty(proposed(base(), 'Q', 'R'), 'R', 1)
    const withTwo = acceptTreaty(proposeTreaty(testMap, s0, 'P', 'R', [NA(9)]), 'R', 2)
    expect(playerState(withTwo, 'P').treaties?.map((t) => t.id)).toEqual([2])
    expect(playerState(withTwo, 'Q').treaties?.map((t) => t.id)).toEqual([1])
    expect(playerState(withTwo, null).treaties).toEqual([])
    expect(playerState(withTwo, 'P').nextTreatyId).toBeUndefined()
    const open = { ...withTwo, treaties: withTwo.treaties?.map((t) => ({ ...t, announced: t.id === 1 })) }
    expect(playerState(open, 'P').treaties?.map((t) => t.id)).toEqual([1, 2])
  })

  it('стан без договорів лишається без поля', () => {
    expect('treaties' in playerState(base(), 'P')).toBe(false)
  })
})
