import { describe, expect, it } from 'vitest'
import { applyFormPhase, applyMovePhase, createGame } from './game'
import { parseGameOptions, startWeekOf } from './options'
import { findLimitResult } from './resolve/victory'
import { scenarioOf, scenariosFor } from './scenarios'
import { stateWith, testMap } from './testkit'
import type { GameState } from './types'

const POWERS = ['P', 'Q', 'R']
const pact = (a: string, b: string) => ({ a, b, announced: false })

describe('parseGameOptions', () => {
  it('порожні й типові налаштування дають undefined (повна гра)', () => {
    expect(parseGameOptions(undefined, POWERS)).toEqual({ ok: true, options: undefined })
    expect(parseGameOptions({}, POWERS)).toEqual({ ok: true, options: undefined })
    expect(parseGameOptions({ startWeek: 1, removed: [], fog: false }, POWERS)).toEqual({ ok: true, options: undefined })
  })

  it('приймає коректні налаштування й відкидає зайві поля', () => {
    expect(parseGameOptions({ turnLimit: 10, startWeek: 53, removed: ['R', 'R'], fog: true, junk: 1 }, POWERS)).toEqual({
      ok: true,
      options: { fog: true, turnLimit: 10, removed: ['R'], startWeek: 53 }
    })
  })

  it.each([
    [{ turnLimit: 2 }],
    [{ turnLimit: 202 }],
    [{ turnLimit: 7 }],
    [{ turnLimit: 10.5 }],
    [{ turnLimit: '10' }],
    [{ startWeek: 0 }],
    [{ startWeek: 521 }],
    [{ startWeek: 1.5 }],
    [{ fog: 'yes' }],
    [{ removed: 'P' }],
    [{ removed: [1] }],
    [{ removed: ['Z'] }],
    ['text'],
    [[1, 2]]
  ])('відхиляє %j', (raw) => {
    expect(parseGameOptions(raw, POWERS).ok).toBe(false)
  })

  it('лишаються щонайменше дві держави', () => {
    expect(parseGameOptions({ removed: ['P'] }, POWERS).ok).toBe(true)
    expect(parseGameOptions({ removed: ['P', 'Q'] }, POWERS).ok).toBe(false)
  })
})

describe('createGame з налаштуваннями', () => {
  it('без налаштувань стан не має поля options', () => {
    expect(createGame(testMap).options).toBeUndefined()
    expect(createGame(testMap, 'majority', {}).options).toBeUndefined()
  })

  it('прибрана держава: без юнітів, провінції нейтральні, вибула з ходу 1', () => {
    const s = createGame(testMap, 'majority', { removed: ['Q'] })
    expect(s.units.map((u) => u.owner)).toEqual(['P', 'R'])
    expect(s.owners['p4']).toBeNull()
    expect(s.owners['p5']).toBeNull()
    expect(s.owners['p1']).toBe('P')
    expect(s.eliminated).toEqual(['Q'])
    expect(s.scSnapshot['Q']).toBe(0)
    expect(s.options).toEqual({ removed: ['Q'] })
  })

  it('id юнітів лишаються підряд, а наступний вільний id за ними', () => {
    const s = createGame(testMap, 'majority', { removed: ['P'] })
    expect(s.units.map((u) => u.id)).toEqual(['u1', 'u2'])
    expect(s.nextUnitId).toBe(3)
  })

  it('невідомі держави в removed ігноруються', () => {
    expect(createGame(testMap, 'majority', { removed: ['Z'] }).eliminated).toEqual([])
  })

  it('прибрана держава не будує й не повертається після ФОРМУ', () => {
    const s0 = createGame(testMap, 'majority', { removed: ['Q'] })
    const s = { ...s0, phase: 'form' as const, afterMove: 'form' as const }
    const n = applyFormPhase(testMap, s, { builds: [{ owner: 'Q', type: 'army', at: 'p4' }], disbands: [] })
    expect(n.units.some((u) => u.owner === 'Q')).toBe(false)
    expect(n.eliminated).toEqual(['Q'])
    expect(n.owners['p4']).toBeNull()
  })

  it('режим «останній живий» рахує лише тих, хто лишився', () => {
    const s0 = createGame(testMap, 'last', { removed: ['Q'] })
    expect(s0.eliminated).toEqual(['Q'])
    // R вибуває у ФОРМІ (немає ЦС), лишається P
    const s = { ...s0, phase: 'form' as const, afterMove: 'form' as const, units: s0.units.filter((u) => u.owner === 'P'), owners: { ...s0.owners, r1: 'P' } }
    expect(applyFormPhase(testMap, s, { builds: [], disbands: [] }).winners).toEqual(['P'])
  })
})

describe('ліміт ходів', () => {
  const formAt = (turn: number, patch: Partial<GameState> = {}, owners: GameState['owners'] = {}) => {
    const base = createGame(testMap, 'majority', { turnLimit: 4 })
    return { ...base, turn, phase: 'form' as const, afterMove: 'form' as const, owners: { ...base.owners, ...owners }, ...patch }
  }
  // P додатково бере нейтральний ЦС p6: у P 3 із 6, лідер, але без більшості
  const lead = { p6: 'P' }
  const form = (s: GameState) => applyFormPhase(testMap, s, { builds: [], disbands: [] })

  it('до ліміту ходу ФОРМ нічого не вирішує', () => {
    const n = form(formAt(2, {}, lead))
    expect(n.winners).toEqual([])
    expect(n.drawn).toBeUndefined()
  })

  it('у ФОРМІ останнього ходу перемагає лідер за ЦС', () => {
    const n = form(formAt(4, {}, lead))
    expect(n.winners).toEqual(['P'])
    expect(n.drawn).toBeUndefined()
  })

  it('без ліміту гра іде далі', () => {
    const s = { ...formAt(4, {}, lead), options: undefined }
    expect(form(s).winners).toEqual([])
  })

  it('рівність на вершині це нічия: усі, хто ділить перше місце', () => {
    // P: p1,p2 = 2; Q: p4,p5 = 2; R: r1 = 1
    const n = form(formAt(4))
    expect(n.winners.sort()).toEqual(['P', 'Q'])
    expect(n.drawn).toBe(true)
  })

  it('перемога за більшістю ЦС раніше за ліміт не стає нічиєю', () => {
    const n = form(formAt(4, {}, { p1: 'Q', p2: 'Q', p6: 'Q' }))
    expect(n.winners).toEqual(['Q'])
    expect(n.drawn).toBeUndefined()
  })

  it('прямі союзники рахуються разом, як у режимі більшості', () => {
    const n = form(formAt(4, { alliances: [pact('P', 'Q')] }))
    expect(n.winners.sort()).toEqual(['P', 'Q'])
    expect(n.drawn).toBeUndefined()
  })

  it('союзний набір із більшою сумою перемагає окремого лідера', () => {
    // P:2 Q:2 R:1; P-R союзники (3), Q сам (2): перемагає набір P+R
    const n = form(formAt(4, { alliances: [pact('P', 'R')] }))
    expect(n.winners.sort()).toEqual(['P', 'R'])
    expect(n.drawn).toBeUndefined()
  })

  it('вибулі не беруть участі в підсумку', () => {
    const n = form(formAt(4, { eliminated: ['Q'] }, { p4: null, p5: null }))
    expect(n.winners).toEqual(['P'])
  })

  it('findLimitResult: null без ліміту й до ліміту', () => {
    const s = formAt(3)
    expect(findLimitResult(testMap, s)).toBeNull()
    expect(findLimitResult(testMap, { ...s, options: undefined, turn: 99 })).toBeNull()
  })

  it('завершена гра не приймає накази', () => {
    const done = form(formAt(4, {}, lead))
    expect(() => applyMovePhase(testMap, stateWith([], done), [])).toThrow()
  })
})

describe('календар і сценарії', () => {
  it('startWeekOf: типово 1', () => {
    expect(startWeekOf(createGame(testMap))).toBe(1)
    expect(startWeekOf(createGame(testMap, 'majority', { startWeek: 40 }))).toBe(40)
  })

  it('на довільній карті лише «Повна гра» і «Швидка гра»', () => {
    expect(scenariosFor(testMap).map((s) => s.id)).toEqual(['full', 'quick'])
  })

  it('«Без Британії» лише на карті Європи з GBR', () => {
    const europe = { ...testMap, id: 'europe', powers: ['GBR', 'FRA', 'GER'] }
    expect(scenariosFor(europe).map((s) => s.id)).toEqual(['full', 'quick', 'noBritain'])
    expect(scenariosFor({ ...europe, powers: ['FRA', 'GER'] }).map((s) => s.id)).toEqual(['full', 'quick'])
  })

  it('scenarioOf впізнає пресет і ігнорує туман', () => {
    expect(scenarioOf(testMap, undefined)?.id).toBe('full')
    expect(scenarioOf(testMap, { turnLimit: 10 })?.id).toBe('quick')
    expect(scenarioOf(testMap, { turnLimit: 10, fog: true })?.id).toBe('quick')
    expect(scenarioOf(testMap, { turnLimit: 12 })).toBeUndefined()
  })
})
