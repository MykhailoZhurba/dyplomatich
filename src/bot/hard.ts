import type { GameMap, GameState, Order, PowerId, Unit } from '../core'
import { applyMovePhase, areFriends, provOf } from '../core'
import { targetScs } from './common'
import { decideBetrayals, MEDIUM_STYLE } from './diplomacy'
import { distanceToProvinces } from './graph'
import { mediumBot, mediumMoveOrders } from './medium'
import type { Bot, BotInput, BotOutput } from './types'

/** Скільки наборів наказів перевіряємо й проти скількох прогнозів ходу суперників */
const CANDIDATES = 8
export const HARD_CANDIDATES = CANDIDATES
const SCENARIOS = 3
/** Випадковість кандидатів: перший акуратний, решта різноманітніші */
const NOISE_WIDE = 7

const W = { enemySc: 14, neutralSc: 10, progress: 1, lost: 20, kill: 6 }

type Dist = Map<string, number>

export interface Eval {
  map: GameMap
  state: GameState
  power: PowerId
  scValue(p: string): number
  dist: Record<Unit['type'], Dist>
}

export function evaluate(ev: Eval, before: GameState, orders: Order[]): number {
  const { power } = ev
  let after
  try {
    after = applyMovePhase(ev.map, before, orders)
  } catch {
    return -Infinity
  }
  const mine = after.state.units.filter((u) => u.owner === power)
  const capture = mine.reduce((sum, u) => sum + ev.scValue(provOf(u.at)), 0)
  const progress = mine.reduce((sum, u) => {
    const was = before.units.find((x) => x.id === u.id)
    const d0 = was ? (ev.dist[was.type].get(was.at) ?? 30) : 30
    const d1 = ev.dist[u.type].get(u.at) ?? 30
    return sum + (d0 - d1) * W.progress
  }, 0)
  const lost = after.result.dislodged.filter((d) => d.unit.owner === power).length
  const kills = after.result.dislodged.filter((d) => d.unit.owner !== power && !areFriends(before, power, d.unit.owner)).length
  return capture + progress - lost * W.lost + kills * W.kill
}

/** Прогноз наказів суперників: «Середній» бот за кожного з них, кілька випадкових варіантів */
export function forecast(input: BotInput, scenario: number): Order[] {
  const { map, power, state } = input
  return map.powers
    .filter((p) => p !== power && !state.eliminated.includes(p))
    .flatMap((p) => {
      const out = mediumBot.decide({ map, power: p, state, seed: (input.seed * 31 + scenario * 977 + p.length) >>> 0 })
      return out.phase === 'move' ? out.orders : []
    })
}

/** Контекст оцінки ходу: цінності ЦС і відстані до цілей. Помста («Ветеран») збільшує цінність ЦС ворога, на якого є образа */
export function makeEval(input: BotInput, scBonus: (owner: PowerId) => number = () => 0, betraying: readonly PowerId[] = []): Eval {
  const { map, power, state } = input
  const targets = targetScs(map, state, power, betraying)
  return {
    map,
    state,
    power,
    scValue: (p) => {
      if (!map.provinces[p]?.supplyCenter) return 0
      const o = state.owners[p]
      if (o === power || (o && areFriends(state, power, o))) return 0
      return o ? W.enemySc + scBonus(o) : W.neutralSc
    },
    dist: { army: distanceToProvinces(map, 'army', targets), fleet: distanceToProvinces(map, 'fleet', targets) }
  }
}

/** Набори наказів, з яких обирає «Складний»: стояти всім і кілька наборів «Середнього» (перший акуратний, решта різноманітніші) */
export function candidateSets(input: BotInput, count = CANDIDATES): Order[][] {
  const holdAll: Order[] = input.state.units.filter((u) => u.owner === input.power).map((u) => ({ type: 'hold', unit: u.id }))
  return [holdAll, ...Array.from({ length: count }, (_, i) => mediumMoveOrders(input, input.seed + i * 101, i === 0 ? 0.5 : NOISE_WIDE))]
}

export const FORECAST_SCENARIOS = SCENARIOS

/** Середня оцінка набору проти прогнозів ходів суперників */
export function scoreSet(ev: Eval, orders: Order[], scenarios: Order[][]): number {
  return scenarios.reduce((sum, others) => sum + evaluate(ev, ev.state, [...orders, ...others]), 0) / scenarios.length
}

function chooseOrders(input: BotInput): Order[] {
  const candidates = candidateSets(input)
  const ev = makeEval(input, undefined, decideBetrayals(input, MEDIUM_STYLE))
  const scenarios = Array.from({ length: SCENARIOS }, (_, s) => forecast(input, s))
  let best = candidates[1] ?? candidates[0] ?? []
  let bestScore = -Infinity
  for (const c of candidates) {
    const score = scoreSet(ev, c, scenarios)
    if (score > bestScore) {
      bestScore = score
      best = c
    }
  }
  return best
}

/** Накази «Складного» без дипломатії: основа й запасний варіант «Ветерана» */
export const hardOrders = chooseOrders

/**
 * Рівень «Складний»: бере кілька наборів наказів «Середнього», прогнозує ходи суперників його ж логікою,
 * проганяє кожен набір через справжній рушій і обирає найкращий за очікуваним результатом.
 * Бачить лише те, що бачить гравець, накази суперників лише вгадує.
 */
export const hardBot: Bot = {
  diplomacy: mediumBot.diplomacy,
  treaties: mediumBot.treaties,
  decide(input: BotInput): BotOutput {
    if (input.state.phase !== 'move') return mediumBot.decide(input)
    const medium = mediumBot.decide(input)
    return { phase: 'move', orders: chooseOrders(input), betray: medium.phase === 'move' ? medium.betray : [] }
  }
}
