import { describe, expect, it } from 'vitest'
import {
  acceptAlliance, applyFormPhase, applyMovePhase, applyPaintPhase, applyRetreatPhase, areAllied, buildMap, createGame, declineAlliance, proposeAlliance,
  provOf, type GameState, type MapDef, type Order, type PowerId
} from '../core'
import europeDef from '../../maps/europe/map.json'
import { createRng, mediumBot } from './index'
import { targetScs } from './common'

const europe = buildMap(europeDef as MapDef)
const MAX_STEPS = 60

interface Stats {
  alliesSeen: number
  allyCaptures: number
  endsOnAllySc: number
  moves: number
}

function diplomacyRound(state: GameState, seed: number): GameState {
  let s = state
  europe.powers.filter((p) => !s.eliminated.includes(p)).forEach((power, i) => {
    for (const a of mediumBot.diplomacy({ map: europe, power, state: s, seed: seed * 31 + i })) {
      if (a.action === 'propose') s = proposeAlliance(s, power, a.other)
      else if (a.action === 'accept') s = acceptAlliance(s, power, a.other)
      else s = declineAlliance(s, power, a.other)
    }
  })
  return s
}

function play(seed: number, stats: Stats): void {
  const rng = createRng(seed)
  let state = createGame(europe)
  for (let step = 0; step < MAX_STEPS && !state.winners.length; step++) {
    const prev = state
    switch (state.phase) {
      case 'move': {
        state = diplomacyRound(state, seed + step)
        const orders: Order[] = []
        const betrayals: [PowerId, PowerId][] = []
        europe.powers.filter((p) => !state.eliminated.includes(p)).forEach((power, i) => {
          const out = mediumBot.decide({ map: europe, power, state, seed: seed * 7919 + step * 131 + i })
          if (out.phase !== 'move') return
          orders.push(...out.orders)
          for (const other of out.betray) betrayals.push([power, other])
        })
        const before = state
        state = applyMovePhase(europe, state, orders, betrayals).state
        for (const u of state.units) {
          const owner = state.owners[provOf(u.at)]
          // лише юніти, що щойно прийшли цього ходу
          if (before.units.find((x) => x.id === u.id)?.at === u.at) continue
          if (!owner || owner === u.owner || !europe.provinces[provOf(u.at)]?.supplyCenter) continue
          stats.moves++
          // союз після зрад цього ходу: перевірка за станом після розрахунку
          if (areAllied(state, owner, u.owner)) stats.endsOnAllySc++
        }
        stats.alliesSeen += before.alliances.length
        break
      }
      case 'retreat':
        state = applyRetreatPhase(europe, state, [], rng)
        break
      case 'paint':
        state = applyPaintPhase(europe, state)
        break
      case 'form':
        state = applyFormPhase(europe, state, { builds: [], disbands: [] }, rng)
        break
      default:
        return
    }
    if (prev.phase === 'paint' || prev.phase === 'form') {
      for (const [id, owner] of Object.entries(state.owners)) {
        const was = prev.owners[id]
        if (was && owner && was !== owner && areAllied(prev, was, owner)) stats.allyCaptures++
      }
    }
  }
}

describe('союзники й чужа земля (боти з дипломатією)', () => {
  it('союзники без зради не забирають землю один одного, а боти рідко стають на союзні ЦС', () => {
    const stats: Stats = { alliesSeen: 0, allyCaptures: 0, endsOnAllySc: 0, moves: 0 }
    for (const seed of [1, 2, 3]) play(seed, stats)
    expect(stats.alliesSeen).toBeGreaterThan(0)
    expect(stats.allyCaptures).toBe(0)
    // серед прибулих на чужий ЦС союзних має бути малий відсоток
    expect(stats.endsOnAllySc).toBeLessThanOrEqual(Math.max(3, stats.moves * 0.25))
  }, 30000)

  it('targetScs не бере ЦС союзника, крім того, кого зраджують', () => {
    let s = createGame(europe)
    s = acceptAlliance(proposeAlliance(s, 'FRA', 'GER'), 'GER', 'FRA')
    const gerSc = Object.values(europe.provinces).find((p) => p.supplyCenter && s.owners[p.id] === 'GER')!.id
    expect(targetScs(europe, s, 'FRA').has(gerSc)).toBe(false)
    expect(targetScs(europe, s, 'FRA', ['GER']).has(gerSc)).toBe(true)
    expect(targetScs(europe, s, 'FRA').size).toBeGreaterThan(0)
  })
})
