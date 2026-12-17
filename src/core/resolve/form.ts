import type { GameMap, GameState, Node, PowerId, UnitType } from '../types'
import { homeScs, provOf } from '../map'
import { areAllied } from '../alliance'
import type { Rng } from './retreat'
import { findLimitResult, findWinner, scCount } from './victory'
import { canStand } from '../formInfo'
import { nextDefaultName } from '../unitNames'

export interface Build {
  owner: PowerId
  type: UnitType
  at: Node
}

export interface FormInput {
  builds: Build[]
  /** Id юнітів, які власники прибирають через перевищення ліміту */
  disbands: string[]
}

/**
 * ФОРМ (CLAUDE.md, розділ 2.3). Ліміт юнітів дорівнює кількості ЦС на кінець попереднього ФОРМУ.
 * 1) прибрати зайві (вибір власника, інакше випадково), або збудувати нові на рідних ЦС;
 * 2) захопити ЦС, де стоять юніти; 3) вибування; 4) знімок ЦС і перевірка перемоги.
 */
export function form(map: GameMap, state: GameState, input: FormInput, rng: Rng = Math.random): GameState {
  let units = [...state.units]
  let nextUnitId = state.nextUnitId

  for (const power of map.powers) {
    if (state.eliminated.includes(power)) continue
    const limit = state.scSnapshot[power] ?? 0
    const mine = units.filter((u) => u.owner === power)
    if (mine.length > limit) {
      const excess = mine.length - limit
      const chosen = [...new Set(input.disbands)].filter((id) => mine.some((u) => u.id === id))
      // Власник не вибрав достатньо юнітів: решту прибираємо повністю випадково
      const rest = mine.filter((u) => !chosen.includes(u.id)).map((u) => u.id)
      for (let i = rest.length - 1; i > 0; i--) {
        const j = Math.floor(rng() * (i + 1))
        ;[rest[i], rest[j]] = [rest[j] as string, rest[i] as string]
      }
      const remove = new Set([...chosen, ...rest].slice(0, excess))
      units = units.filter((u) => !remove.has(u.id))
    } else {
      let room = limit - mine.length
      for (const b of input.builds) {
        if (b.owner !== power || room <= 0) continue
        const p = map.provinces[provOf(b.at)]
        const free = !units.some((u) => provOf(u.at) === provOf(b.at))
        if (p?.supplyCenter && p.initialOwner === power && state.owners[p.id] === power && free && canStand(map, b.type, b.at)) {
          units.push({ id: `u${nextUnitId++}`, owner: power, type: b.type, at: b.at, name: nextDefaultName(units, power, b.type) })
          room--
        }
      }
    }
  }

  const owners = { ...state.owners }
  for (const u of units) {
    const p = map.provinces[provOf(u.at)]
    // ЦС, де стоїть кілька держав (союзники), не захоплюється
    const alone = units.every((o) => o === u || provOf(o.at) !== provOf(u.at))
    // ЦС союзника не захоплюється, доки союз чинний (рішення власника 2026-12-17)
    const ally = !!p && !!owners[p.id] && areAllied(state, owners[p.id] as string, u.owner)
    if (p?.supplyCenter && alone && !ally) owners[p.id] = u.owner
  }

  const eliminated = [...state.eliminated]
  for (const power of map.powers) {
    if (eliminated.includes(power)) continue
    if (homeScs(map, power).every((p) => owners[p.id] !== power)) {
      eliminated.push(power)
      units = units.filter((u) => u.owner !== power)
      for (const id of Object.keys(owners)) if (owners[id] === power) owners[id] = null
    }
  }

  const alliances = state.alliances.filter((x) => !eliminated.includes(x.a) && !eliminated.includes(x.b))
  const proposals = state.proposals.filter((x) => !eliminated.includes(x.from) && !eliminated.includes(x.to))

  const scSnapshot = Object.fromEntries(map.powers.map((p) => [p, scCount(map, owners, p)]))
  const next = { ...state, units, owners, eliminated, scSnapshot, nextUnitId, alliances, proposals }
  const winners = findWinner(map, next)
  if (winners.length) return { ...next, winners }
  const limit = findLimitResult(map, next)
  return limit ? { ...next, winners: limit.winners, ...(limit.drawn ? { drawn: true as const } : {}) } : { ...next, winners }
}
