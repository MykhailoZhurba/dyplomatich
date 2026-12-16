import type { GameMap, GameState, Order, PowerId } from '../core'
import {
  applyFormPhase, applyMovePhase, applyPaintPhase, applyRetreatPhase, areFriends, breakAlliance, formStatus, neighborProvinces, provOf, scCount
} from '../core'
import { decideAllyActions, decideBetrayals, decideTreatyActions, VETERAN_STYLE } from './diplomacy'
import { candidateSets, FORECAST_SCENARIOS, HARD_CANDIDATES, forecast, makeEval, scoreSet, type Eval } from './hard'
import { grudgeOf } from './memory'
import { mediumBot, mediumMoveOrders } from './medium'
import { createRng } from './rng'
import type { Bot, BotInput, BotOutput } from './types'

/** Наборів наказів, що генеруються, і скільки найкращих (за оцінкою на один хід) проходять оцінку на два ходи вперед */
const GENERATED = 14
const TOP = 8
/** Прогнозів ходу суперників для оцінки на два ходи */
const LOOKAHEAD_SCENARIOS = 2
/** Ліміт часу на всю оцінку: після нього беремо найкраще з уже перевіреного (а без перевірених ліміт повертає вибір «Складного») */
export const VETERAN_BUDGET_MS = 1500
/** Вага оцінки одного ходу й оцінки позиції після двох ходів у підсумку */
const W_FIRST = 0.5
const W_SECOND = 1
/** Вага оцінки позиції перед другим ходом проти оцінки після нього */
const W_BETWEEN = 0.4
/** Скільки одиниць цінності ЦС ворога додає кожна одиниця образи на нього */
const REVENGE_SC = 1.2

/** Ваги оцінки позиції: ЦС, захоплення, що настане, загрози, юніти, пофарбовані провінції */
const P = { sc: 12, pendingForm: 8, pendingPaint: 3, standingEnemy: -8, adjacentEnemy: -1.5, adjacentCap: 2, unit: 2, painted: 0.25, lostUnit: -4, win: 500 }

/** Оцінка позиції для держави: чим більше своїх ЦС і менше загроз, тим краще */
export function positionScore(map: GameMap, s: GameState, power: PowerId): number {
  if (s.winners.length) return s.winners.includes(power) ? P.win : -P.win
  const friends = (o: PowerId) => areFriends(s, power, o)
  const mine = s.units.filter((u) => u.owner === power)
  const enemies = s.units.filter((u) => !friends(u.owner))
  const captureNext = s.phase === 'form' || (s.phase === 'retreat' && s.afterMove === 'form')
  let score = scCount(map, s.owners, power) * P.sc
  for (const u of mine) {
    const o = s.owners[provOf(u.at)]
    if (map.provinces[provOf(u.at)]?.supplyCenter && o !== power && !(o && friends(o))) score += captureNext ? P.pendingForm : P.pendingPaint
  }
  for (const pr of Object.values(map.provinces)) {
    const owner = s.owners[pr.id]
    if (owner === power && !pr.supplyCenter && pr.type !== 'water') score += P.painted
    if (owner !== power || !pr.supplyCenter) continue
    if (enemies.some((u) => provOf(u.at) === pr.id)) score += P.standingEnemy
    else score += Math.min(P.adjacentCap, enemies.filter((u) => neighborProvinces(map, u).includes(pr.id)).length) * P.adjacentEnemy
  }
  const sc = scCount(map, s.owners, power)
  score += Math.min(mine.length, sc + 2) * P.unit
  score += s.retreats.filter((r) => r.unit.owner === power).length * P.lostUnit
  return score
}

/** Проганяє відступи, пофарбування й ФОРМ «Середнім» ботом, доки не настане наступний ХІД (чи кінець гри) */
function advanceToMove(map: GameMap, start: GameState, seed: number): GameState {
  const rng = createRng(seed)
  let s = start
  for (let i = 0; i < 4 && s.phase !== 'move' && !s.winners.length; i++) {
    const alive = map.powers.filter((p) => !s.eliminated.includes(p))
    const decide = (power: PowerId, k: number): BotOutput => mediumBot.decide({ map, power, state: s, seed: (seed + k * 13) >>> 0 })
    if (s.phase === 'retreat') {
      const choices = alive.filter((p) => s.retreats.some((r) => r.unit.owner === p)).flatMap((p, k) => {
        const out = decide(p, k)
        return out.phase === 'retreat' ? out.choices : []
      })
      s = applyRetreatPhase(map, s, choices, rng)
    } else if (s.phase === 'paint') {
      s = applyPaintPhase(map, s)
    } else {
      const outs = alive.filter((p) => formStatus(s, p).excess > 0 || formStatus(s, p).room > 0).map((p, k) => decide(p, k))
      const forms = outs.flatMap((o) => (o.phase === 'form' ? [o] : []))
      s = applyFormPhase(map, s, { builds: forms.flatMap((o) => o.builds), disbands: forms.flatMap((o) => o.disbands) }, rng)
    }
  }
  return s
}

/**
 * Оцінка набору наказів на два ходи вперед: цей хід із прогнозом суперників, відступи/пофарбування/ФОРМ між ходами,
 * наступний хід (усі, зокрема ми, ходять як «Середній») і оцінка позиції після нього та перед ним.
 */
function lookahead(input: BotInput, orders: Order[], others: Order[], betrayals: [PowerId, PowerId][], seed: number): number {
  const { map, power, state } = input
  try {
    const first = applyMovePhase(map, state, [...orders, ...others], betrayals).state
    const second = advanceToMove(map, first, seed)
    if (second.winners.length || second.phase !== 'move') return positionScore(map, second, power)
    const next = map.powers
      .filter((p) => !second.eliminated.includes(p))
      .flatMap((p, k) => {
        if (p === power) return mediumMoveOrders({ map, power, state: second, seed: (seed + 7) >>> 0, ...(input.memory ? { memory: input.memory } : {}) }, seed + k, 0.2)
        const out = mediumBot.decide({ map, power: p, state: second, seed: (seed + k * 31) >>> 0 })
        return out.phase === 'move' ? out.orders : []
      })
    const third = applyMovePhase(map, second, next).state
    return W_BETWEEN * positionScore(map, second, power) + positionScore(map, third, power)
  } catch {
    return -Infinity
  }
}
interface Ranked {
  orders: Order[]
  first: number
}

export function veteranOrders(input: BotInput, betray: PowerId[], budgetMs: number): Order[] {
  const start = Date.now()
  const { power, state } = input
  // Зрада діє ще до розрахунку, тож накази плануємо вже без цього союзу
  const planState = betray.reduce((s, other) => breakAlliance(s, power, other), state)
  const plan: BotInput = { ...input, state: planState }
  const ev: Eval = makeEval(plan, (owner) => grudgeOf(input.memory, owner) * REVENGE_SC)
  const scenarios = Array.from({ length: FORECAST_SCENARIOS }, (_, s) => forecast(plan, s))
  const seen = new Set<string>()
  const generated = candidateSets(plan, GENERATED)
  const ranked: Ranked[] = generated
    .filter((c) => {
      const key = JSON.stringify(c)
      return !seen.has(key) && !!seen.add(key)
    })
    .map((orders) => ({ orders, first: scoreSet(ev, orders, scenarios) }))
    .sort((a, b) => b.first - a.first)
  // Вибір «Складного»: найкращий серед його власних кандидатів (стояти всім і перші 8 наборів «Середнього»)
  const hardKeys = new Set(generated.slice(0, HARD_CANDIDATES + 1).map((c) => JSON.stringify(c)))
  const hardPick = ranked.find((r) => hardKeys.has(JSON.stringify(r.orders))) ?? ranked[0]
  if (!hardPick) return []
  const pool = [hardPick, ...ranked.filter((r) => r !== hardPick).slice(0, TOP - 1)]
  const pairs = betray.map((o): [PowerId, PowerId] => [power, o])
  let best = hardPick.orders
  let bestScore = -Infinity
  for (const [i, c] of pool.entries()) {
    if (i > 0 && Date.now() - start > budgetMs) break
    const seed = (input.seed * 17 + i) >>> 0
    const look = scenarios.slice(0, LOOKAHEAD_SCENARIOS).reduce((sum, others) => sum + lookahead(plan, c.orders, others, pairs, seed), 0) / LOOKAHEAD_SCENARIOS
    const score = W_FIRST * c.first + W_SECOND * look
    if (score > bestScore) {
      bestScore = score
      best = c.orders
    }
  }
  return best
}

/**
 * Рівень «Ветеран»: кандидати «Складного», найкращі з них проходять оцінку на два ходи вперед
 * (цей хід, пофарбування чи ФОРМ між ходами і наступний хід, суперники ходять як «Середній»).
 * Пам'ятає образи (зраду й удар по своєму юніту від союзника): мститься, не вірить зрадникові.
 * Дипломатія розрахункова: зраджує, коли виграє від 2 ЦС (від 4, якщо союзник слабший за нього).
 */
export const veteranBot: Bot = {
  remembers: true,
  diplomacy: (input) => decideAllyActions(input, VETERAN_STYLE, createRng(input.seed)),
  // Договори приймає за правилом союзів, але не від того, на кого тримає образу
  treaties: (input) => decideTreatyActions(input, VETERAN_STYLE, createRng(input.seed)),
  decide(input: BotInput): BotOutput {
    if (input.state.phase !== 'move') return mediumBot.decide(input)
    const betray = decideBetrayals(input, VETERAN_STYLE)
    return { phase: 'move', orders: veteranOrders(input, betray, VETERAN_BUDGET_MS), betray }
  }
}
