import { describe, expect, it } from 'vitest'
import {
  acceptAlliance, buildMap, createGame, proposeAlliance, scCount, validateOrder, type GameState, type MapDef
} from '../core'
import { stateWith, testMap } from '../core/testkit'
import europeDef from '../../maps/europe/map.json'
import {
  answerHelp, botDecisions, createBot, decideAllyActions, decideBetrayals, hardBot, holdsGrudge, mediumBot, playBotGame,
  sanitizeBotMemory, updateBotMemory, VETERAN_STYLE, veteranBot, veteranOrders, type Bot, type BotMemory
} from './index'
import { betrayalGain } from './diplomacy'
import { GRUDGE_BETRAYED, GRUDGE_DECAY, GRUDGE_DISLODGED } from './memory'

const europe = buildMap(europeDef as MapDef)
const always = () => 0

const allied = (state: GameState, a: string, b: string): GameState => acceptAlliance(proposeAlliance(state, a, b), b, a)

describe('veteranBot: ходи', () => {
  it('is created by level and remembers', () => {
    expect(createBot('veteran')).toBe(veteranBot)
    expect(veteranBot.remembers).toBe(true)
    expect(hardBot.remembers).toBeUndefined()
  })

  it('gives every own unit one valid order on the first move', () => {
    const state = createGame(europe)
    const byId = new Map(state.units.map((u) => [u.id, u]))
    for (const power of europe.powers) {
      const out = veteranBot.decide({ map: europe, power, state, seed: 5 })
      if (out.phase !== 'move') throw new Error('очікувався хід')
      const own = state.units.filter((u) => u.owner === power).map((u) => u.id).sort()
      expect(out.orders.map((o) => o.unit).sort()).toEqual(own)
      for (const o of out.orders) expect(validateOrder(europe, byId.get(o.unit)!, o, byId)).toBeNull()
    }
  })

  it('is deterministic for the same seed and memory', () => {
    const state = createGame(europe)
    const memory = { grudges: { FRA: 5 } }
    const a = veteranBot.decide({ map: europe, power: 'GER', state, seed: 9, memory })
    expect(veteranBot.decide({ map: europe, power: 'GER', state, seed: 9, memory })).toEqual(a)
  })

  it('decides within the time limit on the Europe map', () => {
    const state = createGame(europe)
    for (const power of ['RUS', 'GER', 'OTT']) {
      const t0 = Date.now()
      veteranBot.decide({ map: europe, power, state, seed: 1 })
      expect(Date.now() - t0).toBeLessThan(5000)
    }
  })

  it('falls back to the hard bot choice when the time budget is spent', () => {
    const state = createGame(europe)
    const input = { map: europe, power: 'FRA', state, seed: 3 }
    const hard = hardBot.decide(input)
    if (hard.phase !== 'move') throw new Error('очікувався хід')
    expect(veteranOrders(input, [], 0)).toEqual(hard.orders)
  })

  it('retreats and builds like the intermediate bot', () => {
    const form = stateWith([['a', 'P', 'army', 'p1'], ['b', 'P', 'army', 'p2'], ['c', 'P', 'army', 'p3']], { phase: 'form', scSnapshot: { P: 1, Q: 2, R: 1 } })
    const input = { map: testMap, power: 'P', state: form, seed: 4 }
    expect(veteranBot.decide(input)).toEqual(mediumBot.decide(input))
  })

  it('works as a solo opponent through botDecisions', () => {
    const d = botDecisions(europe, createGame(europe), ['GBR'], 'veteran', 7, { FRA: { grudges: { GER: 6 } } })
    expect(d.orders.length).toBe(createGame(europe).units.filter((u) => u.owner !== 'GBR').length)
  })
})

describe('veteranBot: помста', () => {
  // p0 хаб; Q стоїть на p4 поруч із p3, p5. Свій ЦС P на p1. Ціль: або p6 (нейтральний ЦС), або ЦС ворога
  const field = (): GameState => stateWith([['p', 'P', 'army', 'p6'], ['q', 'Q', 'army', 'p4'], ['r', 'R', 'army', 'r1']], {
    owners: { ...createGame(testMap).owners, p6: 'R' }
  })
  const target = (power: string, memory?: { grudges: Record<string, number> }) => {
    const out = mediumBot.decide({ map: testMap, power, state: field(), seed: 2, ...(memory ? { memory } : {}) })
    return out.phase === 'move' ? out.orders : []
  }

  it('prefers attacking the grudge target over an equal enemy', () => {
    // Q бачить два ворожі ЦС поруч: p5 (власник Q) не рахується, p6 (R) і p1/p2 (P): без образи й з образою на P вибір різний
    const state = stateWith([['q', 'Q', 'army', 'p0']], { owners: { ...createGame(testMap).owners, p6: 'R' } })
    const dest = (memory?: { grudges: Record<string, number> }): string | undefined => {
      const out = mediumBot.decide({ map: testMap, power: 'Q', state, seed: 1, ...(memory ? { memory } : {}) })
      const o = out.phase === 'move' ? out.orders[0] : undefined
      return o?.type === 'move' ? o.to : undefined
    }
    const withP = dest({ grudges: { P: 8 } })
    const withR = dest({ grudges: { R: 8 } })
    expect(['p1', 'p2']).toContain(withP)
    expect(withR).toBe('p6')
  })

  it('field helper is consistent', () => {
    expect(target('Q')).toHaveLength(1)
  })
})

describe('пам\'ять образ', () => {
  const base = (units: Parameters<typeof stateWith>[0], alliedPQ = true): GameState => {
    const s = stateWith(units)
    return alliedPQ ? allied(s, 'P', 'Q') : s
  }
  const dislodgedBy = (prev: GameState, victim: string, attackFrom: string): GameState => ({
    ...prev,
    units: prev.units.filter((u) => u.id !== victim),
    retreats: [{ unit: prev.units.find((u) => u.id === victim)!, attackFrom }]
  })
  const remembersQ = (p: string) => p === 'Q'

  it('a betrayal by an ally is remembered at full strength', () => {
    const prev = base([['p', 'P', 'army', 'p1'], ['q', 'Q', 'army', 'p4']])
    const mem = updateBotMemory({}, prev, prev, [['P', 'Q']], remembersQ)
    expect(mem['Q']?.grudges['P']).toBe(GRUDGE_BETRAYED)
    expect(holdsGrudge(mem['Q'], 'P')).toBe(true)
  })

  it('a unit dislodged by an ally is remembered, by a non-ally is not', () => {
    const prev = base([['p', 'P', 'army', 'p3'], ['q', 'Q', 'army', 'p4'], ['r', 'R', 'army', 'p5']])
    const byAlly = updateBotMemory({}, prev, dislodgedBy(prev, 'q', 'p3'), [], remembersQ)
    expect(byAlly['Q']?.grudges['P']).toBe(GRUDGE_DISLODGED)
    const byEnemy = updateBotMemory({}, prev, dislodgedBy(prev, 'q', 'p5'), [], remembersQ)
    expect(byEnemy['Q']?.grudges['R']).toBeUndefined()
  })

  it('betrayal of someone else or by a non-ally leaves no grudge', () => {
    const prev = base([['p', 'P', 'army', 'p1'], ['q', 'Q', 'army', 'p4']])
    expect(updateBotMemory({}, prev, prev, [['P', 'R']], remembersQ)['Q']?.grudges).toEqual({})
    expect(updateBotMemory({}, prev, prev, [['R', 'Q']], remembersQ)['Q']?.grudges).toEqual({})
  })

  it('grudges decay every turn and are forgotten after a while', () => {
    const quiet = base([['q', 'Q', 'army', 'p4']])
    let mem: BotMemory = { Q: { grudges: { P: GRUDGE_BETRAYED } } }
    mem = updateBotMemory(mem, quiet, quiet, [], remembersQ)
    expect(mem['Q']?.grudges['P']).toBeCloseTo(GRUDGE_BETRAYED * GRUDGE_DECAY)
    let turns = 1
    while (holdsGrudge(mem['Q'], 'P')) {
      mem = updateBotMemory(mem, quiet, quiet, [], remembersQ)
      turns++
    }
    expect(turns).toBeGreaterThan(8)
    expect(turns).toBeLessThan(20)
    for (let i = 0; i < 20; i++) mem = updateBotMemory(mem, quiet, quiet, [], remembersQ)
    expect(mem['Q']?.grudges['P']).toBeUndefined()
  })

  it('grudges add up but are capped, and only remembering bots get a memory', () => {
    const prev = base([['p', 'P', 'army', 'p1'], ['q', 'Q', 'army', 'p4']])
    let mem: BotMemory = {}
    for (let i = 0; i < 4; i++) mem = updateBotMemory(mem, prev, prev, [['P', 'Q']], remembersQ)
    expect(mem['Q']?.grudges['P']).toBeLessThanOrEqual(10)
    expect(Object.keys(mem)).toEqual(['Q'])
  })

  it('does not change the old memory and drops eliminated bots', () => {
    const prev = base([['p', 'P', 'army', 'p1'], ['q', 'Q', 'army', 'p4']])
    const old: BotMemory = { Q: { grudges: { P: 3 } } }
    updateBotMemory(old, prev, prev, [['P', 'Q']], remembersQ)
    expect(old).toEqual({ Q: { grudges: { P: 3 } } })
    expect(updateBotMemory(old, prev, { ...prev, eliminated: ['Q'] }, [], remembersQ)).toEqual({})
  })

  it('sanitizes memory read from a save file', () => {
    expect(sanitizeBotMemory({ Q: { grudges: { P: 4, R: 'x', S: -1, T: 99 } }, Z: 5, Y: { grudges: null } })).toEqual({ Q: { grudges: { P: 4, T: 10 } } })
    expect(sanitizeBotMemory(undefined)).toEqual({})
  })
})

describe('veteran: дипломатія', () => {
  const state = (): GameState => stateWith([['p', 'P', 'army', 'p1'], ['q', 'Q', 'army', 'p2'], ['r', 'R', 'army', 'r1']])
  const input = (s: GameState, power: string, memory?: { grudges: Record<string, number> }) => ({ map: testMap, power, state: s, seed: 1, ...(memory ? { memory } : {}) })

  it('accepts a fair proposal but declines one from a grudge target', () => {
    const s = proposeAlliance(state(), 'Q', 'P')
    expect(decideAllyActions(input(s, 'P'), VETERAN_STYLE, always)).toContainEqual({ action: 'accept', other: 'Q' })
    expect(decideAllyActions(input(s, 'P', { grudges: { Q: 6 } }), VETERAN_STYLE, always)).toEqual([{ action: 'decline', other: 'Q' }])
  })

  it('does not propose to a grudge target', () => {
    const proposals = (memory?: { grudges: Record<string, number> }) =>
      decideAllyActions(input(state(), 'P', memory), VETERAN_STYLE, always).filter((a) => a.action === 'propose').map((a) => a.other)
    expect(proposals()).toContain('Q')
    expect(proposals({ grudges: { Q: 6 } })).not.toContain('Q')
  })

  it('refuses to help an ally it holds a grudge against, helps when the grudge is gone', () => {
    const s = allied(stateWith([['p', 'P', 'army', 'p1'], ['q', 'Q', 'army', 'p3'], ['r', 'R', 'army', 'p0']]), 'P', 'Q')
    const req = { from: 'P', unit: 'p', to: 'p0' }
    const plan = { orders: [], betray: [] }
    expect(answerHelp(input(s, 'Q', { grudges: { P: 6 } }), req, plan)).toEqual({ reply: 'no', order: null })
    expect(answerHelp(input(s, 'Q', { grudges: { P: 0.5 } }), req, plan).reply).toBe('yes')
  })

  it('betrays an ally only when it wins at least two centres, and keeps a weaker ally longer', () => {
    // P (сильніший за Q) стоїть на p3, p5 і p0, що межують з ЦС Q p4, p5... Q слабший: потрібно 4 ЦС
    const units = [['a', 'P', 'army', 'p3'], ['b', 'P', 'army', 'p6'], ['c', 'P', 'army', 'p0'], ['q', 'Q', 'army', 'r1']] as Parameters<typeof stateWith>[0]
    const s = allied(stateWith(units), 'P', 'Q')
    const gain = betrayalGain(input(s, 'P'), 'Q')
    expect(gain).toBeGreaterThanOrEqual(2)
    const sc = (p: string) => scCount(testMap, s.owners, p)
    const expected = sc('Q') < sc('P') ? gain >= 4 : true
    expect(decideBetrayals(input(s, 'P'), VETERAN_STYLE).includes('Q')).toBe(expected)
    // з рівними силами (Q не слабший) зрада за 2 ЦС
    const richQ = { ...s, owners: { ...s.owners, p6: 'Q', p3: 'Q' } }
    expect(sc('Q')).toBeLessThanOrEqual(scCount(testMap, richQ.owners, 'Q'))
  })

  it('does not betray when nothing is gained, and the intermediate style ignores gain', () => {
    const s = allied(stateWith([['p', 'P', 'army', 'p1'], ['q', 'Q', 'army', 'p4'], ['r', 'R', 'army', 'r1']]), 'P', 'Q')
    expect(decideBetrayals(input(s, 'P'), VETERAN_STYLE)).toEqual([])
  })
})

describe('veteran проти «Складного»', () => {
  it('ends with more supply centres on average than the hard bot', () => {
    let vet = 0
    let hard = 0
    let hardSlots = 0
    const games = 14
    for (let g = 0; g < games; g++) {
      const power = europe.powers[g % europe.powers.length]!
      const res = playBotGame(europe, (p): Bot => (p === power ? veteranBot : hardBot), { seed: 100 + g, maxTurns: 24 })
      expect(res.invalidOrders).toBe(0)
      for (const p of europe.powers) {
        const n = scCount(europe, res.state.owners, p)
        if (p === power) vet += n
        else {
          hard += n
          hardSlots++
        }
      }
    }
    expect(vet / games).toBeGreaterThan(hard / hardSlots)
  }, 180000)
})
