import type { GameMap, GameState, PowerId } from '../core'
import type { Trigger } from './phrases'

/** Що бот хоче сказати: від кого, кому (державі чи всім) і з якого приводу */
export interface Reaction {
  from: PowerId
  to: PowerId | 'all'
  trigger: Trigger
  /** Держава, якої стосується подія: підставляється у фразу */
  other?: PowerId
}

/** Реакції ботів на результат розрахунку: зрада, вибитий юніт, втрачені й захоплені центри, вибування, кінець гри */
export function botReactions(
  map: GameMap,
  prev: GameState,
  next: GameState,
  betrayals: readonly (readonly [PowerId, PowerId])[],
  isBot: (power: PowerId) => boolean
): Reaction[] {
  const out: Reaction[] = []
  for (const [from, to] of betrayals) if (isBot(to)) out.push({ from: to, to: from, trigger: 'betrayed', other: from })
  for (const r of next.retreats) if (isBot(r.unit.owner)) out.push({ from: r.unit.owner, to: 'all', trigger: 'unitDislodged' })
  for (const [id, now] of Object.entries(next.owners)) {
    const before = prev.owners[id]
    if (before === now || !map.provinces[id]?.supplyCenter || !before || !now) continue
    if (isBot(before)) out.push({ from: before, to: now, trigger: 'centreLost', other: now })
    if (isBot(now)) out.push({ from: now, to: before, trigger: 'centreTaken', other: before })
  }
  for (const p of next.eliminated) if (!prev.eliminated.includes(p) && isBot(p)) out.push({ from: p, to: 'all', trigger: 'eliminated' })
  if (next.winners.length && !prev.winners.length) {
    for (const p of map.powers.filter(isBot)) out.push({ from: p, to: 'all', trigger: next.winners.includes(p) ? 'win' : 'lose' })
  }
  return out
}
