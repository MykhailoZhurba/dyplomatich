import type { GameMap, GameState, Node, PowerId, Unit, UnitType } from '../types'
import { homeScs, neighborNodes, provOf } from '../map'
import { findWinner, scCount } from './victory'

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

/** Відстань (кроків) від юніта до найближчого рідного ЦС держави, для автоматичного вибору, кого прибрати */
function distanceToHome(map: GameMap, u: Unit): number {
  const homes = new Set(homeScs(map, u.owner).map((p) => p.id))
  if (homes.has(provOf(u.at))) return 0
  const seen = new Set([u.at])
  let frontier: Node[] = [u.at]
  for (let d = 1; frontier.length; d++) {
    const next: Node[] = []
    for (const n of frontier) {
      for (const m of neighborNodes(map, { ...u, at: n })) {
        if (seen.has(m)) continue
        if (homes.has(provOf(m))) return d
        seen.add(m)
        next.push(m)
      }
    }
    frontier = next
  }
  return Infinity
}

const canStand = (map: GameMap, type: UnitType, at: Node): boolean => {
  const p = map.provinces[provOf(at)]
  if (!p || p.type === 'water') return false
  return type === 'army' ? at === p.id : p.type === 'coast' && at in map.fleetAdj
}

/**
 * ФОРМ (CLAUDE.md, розділ 2.3). Ліміт юнітів дорівнює кількості ЦС на кінець попереднього ФОРМУ.
 * 1) прибрати зайві (вибір власника, інакше найдальші від дому), або збудувати нові на рідних ЦС;
 * 2) захопити ЦС, де стоять юніти; 3) вибування; 4) знімок ЦС і перевірка перемоги.
 */
export function form(map: GameMap, state: GameState, input: FormInput): GameState {
  let units = [...state.units]
  let nextUnitId = state.nextUnitId

  for (const power of map.powers) {
    if (state.eliminated.includes(power)) continue
    const limit = state.scSnapshot[power] ?? 0
    const mine = units.filter((u) => u.owner === power)
    if (mine.length > limit) {
      const excess = mine.length - limit
      const chosen = input.disbands.filter((id) => mine.some((u) => u.id === id))
      const rest = mine
        .filter((u) => !chosen.includes(u.id))
        .sort((a, b) => distanceToHome(map, b) - distanceToHome(map, a) || a.id.localeCompare(b.id))
      const remove = new Set([...chosen, ...rest.map((u) => u.id)].slice(0, excess))
      units = units.filter((u) => !remove.has(u.id))
    } else {
      let room = limit - mine.length
      for (const b of input.builds) {
        if (b.owner !== power || room <= 0) continue
        const p = map.provinces[provOf(b.at)]
        const free = !units.some((u) => provOf(u.at) === provOf(b.at))
        if (p?.supplyCenter && p.initialOwner === power && state.owners[p.id] === power && free && canStand(map, b.type, b.at)) {
          units.push({ id: `u${nextUnitId++}`, owner: power, type: b.type, at: b.at })
          room--
        }
      }
    }
  }

  const owners = { ...state.owners }
  for (const u of units) {
    const p = map.provinces[provOf(u.at)]
    if (p?.supplyCenter) owners[p.id] = u.owner
  }

  const eliminated = [...state.eliminated]
  for (const power of map.powers) {
    if (eliminated.includes(power)) continue
    if (homeScs(map, power).every((p) => owners[p.id] !== power)) {
      eliminated.push(power)
      units = units.filter((u) => u.owner !== power)
      for (const p of Object.values(map.provinces)) if (p.supplyCenter && owners[p.id] === power) owners[p.id] = null
    }
  }

  const scSnapshot = Object.fromEntries(map.powers.map((p) => [p, scCount(map, owners, p)]))
  const next = { ...state, units, owners, eliminated, scSnapshot, nextUnitId }
  return { ...next, winner: findWinner(map, next) }
}
