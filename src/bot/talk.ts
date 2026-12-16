import type { GameMap, GameState, PowerId } from '../core'
import { acceptAlliance, acceptTreaty, declineAlliance, declineTreaty, proposeAlliance } from '../core'
import { createBot } from './create'
import type { Reaction } from './reactions'
import type { BotLevel, BotMemory } from './types'
import { playerState } from './view'

export interface BotTalk {
  state: GameState
  reactions: Reaction[]
  /** Держави, які в цей виклик запропонували союз */
  proposed: PowerId[]
}

/**
 * Боти відповідають на пропозиції союзу й, якщо дозволено, самі пропонують його сусідам.
 * Спільне для хоста мережевої гри й одиночної гри.
 */
export function applyBotDiplomacy(
  map: GameMap,
  state: GameState,
  bots: ReadonlyMap<PowerId, BotLevel>,
  seed: number,
  canPropose: (power: PowerId) => boolean,
  memory: BotMemory = {}
): BotTalk {
  let s = state
  const reactions: Reaction[] = []
  const proposed: PowerId[] = []
  let i = 0
  for (const [power, level] of bots) {
    if (s.eliminated.includes(power)) continue
    const bot = createBot(level)
    const input = { map, power, state: playerState(s, power, map), seed: (seed + i++ * 7919) >>> 0, ...(memory[power] ? { memory: memory[power] } : {}) }
    // Пропозиції договорів: приймає за тим самим правилом, що й союзи
    for (const a of bot.treaties(input)) {
      try {
        s = a.action === 'accept' ? acceptTreaty(s, power, a.id) : declineTreaty(s, power, a.id)
      } catch {
        // пропозицію скасовано чи держава вибула
      }
    }
    const actions = bot.diplomacy({ ...input, state: playerState(s, power, map) })
    for (const a of actions) {
      try {
        if (a.action === 'accept') {
          s = acceptAlliance(s, power, a.other)
          reactions.push({ from: power, to: a.other, trigger: 'allyAccepted', other: a.other })
        } else if (a.action === 'decline') {
          s = declineAlliance(s, power, a.other)
          reactions.push({ from: power, to: a.other, trigger: 'allyDeclined', other: a.other })
        } else if (canPropose(power) && !proposed.includes(power)) {
          s = proposeAlliance(s, power, a.other)
          proposed.push(power)
        }
      } catch {
        // пропозиція вже втратила сенс (союз є, держава вибула): бот її пропускає
      }
    }
  }
  return { state: s, reactions, proposed }
}
