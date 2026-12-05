import type { Build, GameMap, GameState, Order, PowerId, RetreatChoice } from '../core'
import { createBot } from './create'
import type { BotLevel } from './types'

/** Рішення всіх ботів на поточну фазу, злиті докупи: для одиночної гри, де людина грає лише за свою державу */
export interface BotDecisions {
  orders: Order[]
  choices: RetreatChoice[]
  builds: Build[]
  disbands: string[]
}

export function botDecisions(map: GameMap, state: GameState, humans: readonly PowerId[], level: BotLevel, seed: number): BotDecisions {
  const bot = createBot(level)
  const out: BotDecisions = { orders: [], choices: [], builds: [], disbands: [] }
  const botPowers = map.powers.filter((p) => !humans.includes(p) && !state.eliminated.includes(p))
  botPowers.forEach((power, i) => {
    const d = bot.decide({ map, power, state, seed: (seed + i * 17) >>> 0 })
    if (d.phase === 'move') out.orders.push(...d.orders)
    else if (d.phase === 'retreat') out.choices.push(...d.choices)
    else if (d.phase === 'form') {
      out.builds.push(...d.builds)
      out.disbands.push(...d.disbands)
    }
  })
  return out
}
