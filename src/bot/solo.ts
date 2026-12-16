import type { Build, GameMap, GameState, Order, PowerId, RetreatChoice } from '../core'
import { fogged } from '../core'
import { createBot } from './create'
import type { BotLevel, BotMemory } from './types'

/** Рішення всіх ботів на поточну фазу, злиті докупи: для одиночної гри, де людина грає лише за свою державу */
export interface BotDecisions {
  orders: Order[]
  choices: RetreatChoice[]
  builds: Build[]
  disbands: string[]
  /** Пари [бот, колишній союзник]: розрив союзу разом із наказами */
  betrayals: [PowerId, PowerId][]
}

export function botDecisions(map: GameMap, state: GameState, humans: readonly PowerId[], level: BotLevel, seed: number, memory: BotMemory = {}): BotDecisions {
  const bot = createBot(level)
  const out: BotDecisions = { orders: [], choices: [], builds: [], disbands: [], betrayals: [] }
  const botPowers = map.powers.filter((p) => !humans.includes(p) && !state.eliminated.includes(p))
  botPowers.forEach((power, i) => {
    const d = bot.decide({ map, power, state: fogged(map, state, power), seed: (seed + i * 17) >>> 0, ...(memory[power] ? { memory: memory[power] } : {}) })
    if (d.phase === 'move') {
      out.orders.push(...d.orders)
      out.betrayals.push(...d.betray.map((other): [PowerId, PowerId] => [power, other]))
    }
    else if (d.phase === 'retreat') out.choices.push(...d.choices)
    else if (d.phase === 'form') {
      out.builds.push(...d.builds)
      out.disbands.push(...d.disbands)
    }
  })
  return out
}
