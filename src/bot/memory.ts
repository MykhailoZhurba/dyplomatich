import type { GameState, PowerId } from '../core'
import { areAllied, provOf } from '../core'
import type { BotMemory, PowerMemory } from './types'

/** Скільки образи додає зрада (розірвання союзу разом із ходом) і вибитий юніт від союзника */
export const GRUDGE_BETRAYED = 6
export const GRUDGE_DISLODGED = 4
/** Образа згасає за кожен хід (множник) і зникає, коли стає меншою за поріг забуття */
export const GRUDGE_DECAY = 0.9
const FORGET_BELOW = 0.4
const GRUDGE_MAX = 10
/** Від цієї сили образи бот відмовляється від союзу й допомоги, а ціль стає пріоритетною: ~13 ходів після зради, ~9 після вибитого юніта */
export const GRUDGE_ACTIVE = 1.5

export const grudgeOf = (memory: PowerMemory | undefined, power: PowerId): number => memory?.grudges[power] ?? 0

/** Чи тримає бот зло на цю державу: не вірить їй і мститиме */
export const holdsGrudge = (memory: PowerMemory | undefined, power: PowerId): boolean => grudgeOf(memory, power) >= GRUDGE_ACTIVE

const decayed = (m: PowerMemory | undefined): Record<PowerId, number> =>
  Object.fromEntries(
    Object.entries(m?.grudges ?? {})
      .map(([p, v]): [PowerId, number] => [p, v * GRUDGE_DECAY])
      .filter(([, v]) => v >= FORGET_BELOW)
  )

/**
 * Пам'ять ботів після розрахунку ходу. Бот помічає лише те, що бачить гравець: розрив союзу з ним у цей хід
 * і власні вибиті юніти. Образа на державу виникає, якщо вона зрадила або вибила його юніт, поки була союзником
 * (союз за станом до ходу). Решта образ згасає: один виклик на хід.
 * `remembers` каже, чия це пам'ять (лише ботів, що пам'ятають). Повертає нову пам'ять, вхідну не змінює.
 */
export function updateBotMemory(
  memory: BotMemory,
  prev: GameState,
  next: GameState,
  betrayals: readonly (readonly [PowerId, PowerId])[],
  remembers: (power: PowerId) => boolean
): BotMemory {
  const out: BotMemory = {}
  const owners = new Set([...Object.keys(memory), ...prev.units.map((u) => u.owner)])
  for (const power of owners) {
    if (!remembers(power) || next.eliminated.includes(power)) continue
    const grudges = decayed(memory[power])
    const add = (other: PowerId, amount: number) => {
      if (other !== power) grudges[other] = Math.min(GRUDGE_MAX, (grudges[other] ?? 0) + amount)
    }
    for (const [from, to] of betrayals) if (to === power && areAllied(prev, from, power)) add(from, GRUDGE_BETRAYED)
    for (const r of next.retreats) {
      if (r.unit.owner !== power) continue
      const attacker = prev.units.find((u) => provOf(u.at) === r.attackFrom)
      if (attacker && areAllied(prev, power, attacker.owner)) add(attacker.owner, GRUDGE_DISLODGED)
    }
    out[power] = { grudges }
  }
  return out
}

/** Пам'ять з файлу збереження: лише очікувана форма й скінченні числа, решта відкидається */
export function sanitizeBotMemory(raw: unknown): BotMemory {
  const out: BotMemory = {}
  if (!raw || typeof raw !== 'object') return out
  for (const [power, m] of Object.entries(raw)) {
    const g = (m as { grudges?: unknown } | null)?.grudges
    if (!g || typeof g !== 'object') continue
    out[power] = {
      grudges: Object.fromEntries(
        Object.entries(g).filter((e): e is [string, number] => typeof e[1] === 'number' && Number.isFinite(e[1]) && e[1] > 0).map(([p, v]) => [p, Math.min(v, GRUDGE_MAX)])
      )
    }
  }
  return out
}
