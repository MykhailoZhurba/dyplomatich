import type { GameMap, GameOptions, GameState, Order, PowerId, VictoryMode } from '../core'
import {
  applyFormPhase, applyMovePhase, applyPaintPhase, applyRetreatPhase, areFriends, createGame, fogged, validateOrder
} from '../core'
import { updateBotMemory } from './memory'
import { createRng } from './rng'
import type { Bot, BotMemory, BotOutput } from './types'

export interface SimOptions {
  seed: number
  /** Стоп, коли хід гри досягне цього номера */
  maxTurns: number
  victoryMode?: VictoryMode
  /** Налаштування партії (наприклад, туман: боти тоді бачать лише своє) */
  options?: GameOptions
}

export interface SimResult {
  state: GameState
  /** Пам'ять ботів, що пам'ятають (образи) на кінець гри */
  memory: BotMemory
  /** Накази, які не пройшли перевірку (бот не повинен їх здавати) */
  invalidOrders: number
}

type Out<P extends BotOutput['phase']> = Extract<BotOutput, { phase: P }>

/** Прогін гри ботів: один бот на всіх або свій на кожну державу. Для тестів і налаштування */
export function playBotGame(map: GameMap, botOf: Bot | ((power: PowerId) => Bot), opts: SimOptions): SimResult {
  const botFor = (power: PowerId): Bot => ('decide' in botOf ? botOf : botOf(power))
  const rng = createRng(opts.seed)
  let state = createGame(map, opts.victoryMode ?? 'majority', opts.options)
  let invalidOrders = 0
  let memory: BotMemory = {}
  const decide = <P extends BotOutput['phase']>(phase: P): Out<P>[] =>
    map.powers
      .filter((p) => !state.eliminated.includes(p))
      .map((power, i) => {
        const out = botFor(power).decide({ map, power, state: fogged(map, state, power), seed: (opts.seed * 7919 + state.turn * 131 + i * 17) >>> 0, ...(memory[power] ? { memory: memory[power] } : {}) })
        if (out.phase !== phase) throw new Error(`Бот ${power} повернув фазу ${out.phase}, а очікувалась ${phase}`)
        return out as Out<P>
      })

  for (let step = 0; step < opts.maxTurns * 4 + 8 && !state.winners.length && state.turn <= opts.maxTurns; step++) {
    switch (state.phase) {
      case 'move': {
        const orders: Order[] = decide('move').flatMap((o) => o.orders)
        const byId = new Map(state.units.map((u) => [u.id, u]))
        const friends = (a: PowerId, b: PowerId) => areFriends(state, a, b)
        for (const o of orders) {
          const unit = byId.get(o.unit)
          if (!unit || validateOrder(map, unit, o, byId, friends) !== null) invalidOrders++
        }
        const prev = state
        state = applyMovePhase(map, state, orders).state
        memory = updateBotMemory(memory, prev, state, [], (p) => botFor(p).remembers === true)
        break
      }
      case 'retreat':
        state = applyRetreatPhase(map, state, decide('retreat').flatMap((o) => o.choices), rng)
        break
      case 'paint':
        state = applyPaintPhase(map, state)
        break
      case 'form': {
        const outs = decide('form')
        state = applyFormPhase(map, state, { builds: outs.flatMap((o) => o.builds), disbands: outs.flatMap((o) => o.disbands) }, rng)
        break
      }
    }
  }
  return { state, memory, invalidOrders }
}
