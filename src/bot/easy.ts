import type { Build, GameMap, GameState, Order, PowerId, ProvinceId, RetreatChoice } from '../core'
import { areFriends, buildSlots, formStatus, neighborNodes, provOf, retreatOptions, validateOrder } from '../core'
import { distanceToProvinces } from './graph'
import { createRng, pick, shuffle, type Rng } from './rng'
import type { Bot, BotInput, BotOutput } from './types'

/** Шанс піти ближче до найближчого чужого чи нейтрального ЦС, якщо такий хід є */
const P_ADVANCE = 0.85
/** Шанс випадкового валідного ходу, якщо наближення немає */
const P_WANDER = 0.3
/** Шанс збудувати флот, а не армію, на прибережному ЦС */
const P_FLEET = 0.4

const targetScs = (map: GameMap, state: GameState, power: PowerId): Set<ProvinceId> =>
  new Set(Object.values(map.provinces).filter((p) => p.supplyCenter && state.owners[p.id] !== power).map((p) => p.id))

function moveOrders({ map, power, state }: BotInput, rng: Rng): Order[] {
  const mine = shuffle(rng, state.units.filter((u) => u.owner === power))
  const targets = targetScs(map, state, power)
  const dist = { army: distanceToProvinces(map, 'army', targets), fleet: distanceToProvinces(map, 'fleet', targets) }
  const byId = new Map(state.units.map((u) => [u.id, u]))
  const friends = (a: string, b: string) => areFriends(state, a, b)
  // Свої юніти не атакуємо й не ставимо двох в одну провінцію
  const taken = new Set(mine.map((u) => provOf(u.at)))
  return mine.map((u): Order => {
    const hold: Order = { type: 'hold', unit: u.id }
    const here = dist[u.type].get(u.at) ?? Infinity
    const moves = neighborNodes(map, u)
      .filter((to) => !taken.has(provOf(to)))
      .map((to): Order => ({ type: 'move', unit: u.id, to }))
      .filter((o) => validateOrder(map, u, o, byId, friends) === null)
    const closer = moves.filter((o) => o.type === 'move' && (dist[u.type].get(o.to) ?? Infinity) < here)
    const choice = closer.length && rng() < P_ADVANCE ? pick(rng, closer) : rng() < P_WANDER ? pick(rng, moves) : undefined
    if (choice?.type !== 'move') return hold
    taken.add(provOf(choice.to))
    return choice
  })
}

function retreatChoices({ map, power, state }: BotInput, rng: Rng): RetreatChoice[] {
  const friends = (a: string, b: string) => areFriends(state, a, b)
  const taken = new Set<ProvinceId>()
  return state.retreats
    .filter((r) => r.unit.owner === power)
    .flatMap((r) => {
      const to = pick(rng, retreatOptions(map, state.units, r, friends).filter((n) => !taken.has(provOf(n))))
      if (!to) return []
      taken.add(provOf(to))
      return [{ unit: r.unit.id, to }]
    })
}

/** Вузол для флоту в провінції: сама провінція або перший її берег */
const fleetNode = (map: GameMap, id: ProvinceId): string | undefined =>
  id in map.fleetAdj ? id : Object.keys(map.fleetAdj).find((n) => n.startsWith(`${id}/`))

function formChoices({ map, power, state }: BotInput, rng: Rng): { builds: Build[]; disbands: string[] } {
  const { excess, room } = formStatus(state, power)
  const disbands = shuffle(rng, state.units.filter((u) => u.owner === power))
    .slice(0, excess)
    .map((u) => u.id)
  const builds = shuffle(rng, buildSlots(map, state, power))
    .slice(0, room)
    .map((id): Build => {
      const node = map.provinces[id]?.type === 'coast' && rng() < P_FLEET ? fleetNode(map, id) : undefined
      return node ? { owner: power, type: 'fleet', at: node } : { owner: power, type: 'army', at: id }
    })
  return { builds, disbands }
}

/** Рівень «Новачок»: іде до найближчих чужих ЦС, інакше стоїть чи блукає. Сапортів і конвоїв немає */
export const easyBot: Bot = {
  decide(input: BotInput): BotOutput {
    const rng = createRng(input.seed)
    switch (input.state.phase) {
      case 'move':
        return { phase: 'move', orders: moveOrders(input, rng), betray: [] }
      case 'retreat':
        return { phase: 'retreat', choices: retreatChoices(input, rng) }
      case 'form':
        return { phase: 'form', ...formChoices(input, rng) }
      default:
        return { phase: 'none' }
    }
  }
}
