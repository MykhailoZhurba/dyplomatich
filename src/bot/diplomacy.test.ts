import { describe, expect, it } from 'vitest'
import { acceptAlliance, proposeAlliance, type GameState } from '../core'
import { stateWith, testMap } from '../core/testkit'
import { createRng, decideAllyActions, decideBetrayals, EASY_STYLE, MEDIUM_STYLE, phraseFor, TRIGGERS } from './index'

const base = (): GameState => stateWith([['p', 'P', 'army', 'p1'], ['q', 'Q', 'army', 'p2'], ['r', 'R', 'army', 'r1']])
const input = (state: GameState, power: string) => ({ map: testMap, power, state, seed: 1 })
const always = () => 0

describe('decideAllyActions', () => {
  it('accepts a proposal from a comparable neighbour when the roll succeeds', () => {
    const state = proposeAlliance(base(), 'Q', 'P')
    expect(decideAllyActions(input(state, 'P'), MEDIUM_STYLE, always)).toContainEqual({ action: 'accept', other: 'Q' })
  })

  it('declines when the roll fails', () => {
    const state = proposeAlliance(base(), 'Q', 'P')
    expect(decideAllyActions(input(state, 'P'), MEDIUM_STYLE, () => 0.99)).toEqual([{ action: 'decline', other: 'Q' }])
  })

  it('declines a proposal from a power far stronger than itself', () => {
    const owners = { ...base().owners, ...Object.fromEntries(Object.values(testMap.provinces).filter((x) => x.supplyCenter).map((x) => [x.id, 'Q'])) }
    const state = proposeAlliance({ ...base(), owners }, 'Q', 'P')
    expect(decideAllyActions(input(state, 'P'), MEDIUM_STYLE, always)).toEqual([{ action: 'decline', other: 'Q' }])
  })

  it('does not take a third ally', () => {
    let state = proposeAlliance(base(), 'Q', 'P')
    state = acceptAlliance(state, 'P', 'Q')
    state = proposeAlliance(state, 'R', 'P')
    state = acceptAlliance(state, 'P', 'R')
    const extra = { ...state, proposals: [{ from: 'Q', to: 'P' }] }
    expect(decideAllyActions(input(extra, 'P'), MEDIUM_STYLE, always).some((a) => a.action === 'accept')).toBe(false)
  })

  it('the beginner rarely proposes, the intermediate bot proposes to a neighbour', () => {
    const state = base()
    expect(decideAllyActions(input(state, 'P'), EASY_STYLE, () => 0.99).some((a) => a.action === 'propose')).toBe(false)
    expect(decideAllyActions(input(state, 'P'), MEDIUM_STYLE, always).some((a) => a.action === 'propose')).toBe(true)
  })
})

describe('decideBetrayals', () => {
  const strongQ = (): GameState => {
    let state = proposeAlliance(base(), 'P', 'Q')
    state = acceptAlliance(state, 'Q', 'P')
    const owners = Object.fromEntries(Object.entries(state.owners).map(([k, v]) => [k, v === 'P' ? 'P' : v]))
    // Q має 8 ЦС за умовною ознакою: підміняємо підрахунок через власників
    const many = Object.fromEntries(Array.from({ length: 8 }, (_, i) => [`z${i}`, 'Q']))
    return { ...state, owners: { ...owners, ...many } }
  }

  it('betrays an ally that grew far stronger, only when the style allows it', () => {
    const map = { ...testMap, provinces: { ...testMap.provinces, ...Object.fromEntries(Array.from({ length: 8 }, (_, i) => [`z${i}`, { id: `z${i}`, name: `z${i}`, type: 'land' as const, supplyCenter: true }])) } }
    const state = strongQ()
    expect(decideBetrayals({ map, power: 'P', state, seed: 1 }, MEDIUM_STYLE)).toEqual(['Q'])
    expect(decideBetrayals({ map, power: 'P', state, seed: 1 }, EASY_STYLE)).toEqual([])
  })

  it('keeps an ally of similar size', () => {
    let state = proposeAlliance(base(), 'P', 'Q')
    state = acceptAlliance(state, 'Q', 'P')
    expect(decideBetrayals(input(state, 'P'), MEDIUM_STYLE)).toEqual([])
  })
})

describe('phraseFor', () => {
  it('has a phrase for every trigger, power and language, with the name filled in', () => {
    for (const trigger of TRIGGERS) {
      for (const power of ['GBR', 'FRA', 'GER', 'AUH', 'ITA', 'OTT', 'RUS', 'XXX']) {
        for (const lang of ['uk', 'en'] as const) {
          const text = phraseFor(trigger, power, lang, createRng(3), 'Франція')
          expect(text.length).toBeGreaterThan(5)
          expect(text).not.toContain('{other}')
        }
      }
    }
  })

  it('adds the exclamation in the power own language to the main phrase', () => {
    const text = phraseFor('betrayed', 'FRA', 'uk', createRng(1), 'Німеччина')
    expect(text).toMatch(/Merde!|Putain!|Zut alors!/)
    expect(text).toContain('Німеччина')
    expect(phraseFor('betrayed', 'RUS', 'en', createRng(1), 'Italy')).toMatch(/Блядь!|Твою мать!|Чорт!/)
  })

  it('is deterministic for the same seed', () => {
    expect(phraseFor('win', 'ITA', 'en', createRng(5))).toBe(phraseFor('win', 'ITA', 'en', createRng(5)))
  })
})
