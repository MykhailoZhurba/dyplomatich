import type { Build, Order, PowerId, ProvinceId, RetreatChoice, Unit } from '../core'
import { areAllied, areFriends, buildSlots, formStatus, neighborNodes, neighborProvinces, provOf, retreatOptions, validateOrder } from '../core'
import { fleetNode, targetScs, treatyBlock } from './common'
import { grudgeOf } from './memory'
import { decideAllyActions, decideBetrayals, decideTreatyActions, MEDIUM_STYLE } from './diplomacy'
import { distanceToProvinces } from './graph'
import { createRng, shuffle, type Rng } from './rng'
import type { Bot, BotInput, BotOutput } from './types'

/** Ваги оцінки ходу. Це налаштування сили бота: їх крутять за результатами прогонів */
const W = {
  enemySc: 14,
  neutralSc: 10,
  closer: 2,
  threat: 1.5,
  /** Атака на зайняту провінцію без жодного підсилення марна: сила 1 проти захисту 1 */
  noSupportAttack: 6,
  /** Втримати свій ЦС, який загрожені, або дочекатися ФОРМУ на чужому ЦС */
  stayOnOwnThreatened: 5,
  stayNoise: 0.5,
  noise: 0.5,
  retreatOwnSc: 3,
  /** Помста: надбавка за кожну одиницю образи на державу, що володіє ЦС чи стоїть у провінції */
  revengeSc: 1.2,
  revengeUnit: 0.6,
  /** Стати на землю союзника, яку рушій усе одно не віддасть: марно, тож лише дрібний штраф */
  allyLand: 1
}

/** Скільки чужих (не союзних) юнітів можуть зайти в кожну провінцію наступного ходу */
function threatMap({ map, power, state }: BotInput): Map<ProvinceId, number> {
  const out = new Map<ProvinceId, number>()
  for (const u of state.units) {
    if (areFriends(state, power, u.owner)) continue
    for (const p of neighborProvinces(map, u)) out.set(p, (out.get(p) ?? 0) + 1)
  }
  return out
}

interface Ctx {
  input: BotInput
  /** Випадкова добавка до оцінки ходу: більша дає різноманітніші набори наказів */
  noise: number
  threat: Map<ProvinceId, number>
  /** Вхід заборонено договором про ненапад (крім партнерів, яких зраджуємо цього ходу) */
  blocked(to: string): boolean
  /** Союзники, яких бот зраджує цього ходу: їхні ЦС знову ціль */
  betraying: PowerId[]
  /** Цінність провінції для держави: чужий чи нейтральний ЦС */
  scValue(p: ProvinceId): number
}

function context(input: BotInput, noise = W.noise): Ctx {
  const { map, power, state } = input
  const scValue = (p: ProvinceId): number => {
    if (!map.provinces[p]?.supplyCenter) return 0
    const owner = state.owners[p]
    if (owner === power || (owner && areFriends(state, power, owner))) return 0
    return owner ? W.enemySc + grudgeOf(input.memory, owner) * W.revengeSc : W.neutralSc
  }
  const betraying = decideBetrayals(input, MEDIUM_STYLE)
  return { input, noise, threat: threatMap(input), blocked: treatyBlock(state, power, state.treaties?.length ? betraying : []), betraying, scValue }
}

interface Candidate {
  unit: Unit
  order: Order
  to: ProvinceId
  score: number
}

function moveOrders(ctx: Ctx, rng: Rng): Order[] {
  const { map, power, state } = ctx.input
  const friends = (a: string, b: string) => areFriends(state, a, b)
  const mine = state.units.filter((u) => u.owner === power)
  const byId = new Map(state.units.map((u) => [u.id, u]))
  const targets = targetScs(map, state, power, ctx.betraying)
  const dist = { army: distanceToProvinces(map, 'army', targets), fleet: distanceToProvinces(map, 'fleet', targets) }
  const defenderAt = (p: ProvinceId): boolean => state.units.some((x) => provOf(x.at) === p && !friends(power, x.owner))
  const borders = (u: Unit, p: ProvinceId): boolean => neighborProvinces(map, u).includes(p)

  const candidates: Candidate[] = mine.flatMap((u) => {
    const here = dist[u.type].get(u.at) ?? Infinity
    const atP = provOf(u.at)
    const holdsOwnThreatened = state.owners[atP] === power && map.provinces[atP]?.supplyCenter && (ctx.threat.get(atP) ?? 0) > 0
    // Стояти на ЦС, який ще не наш, значить захопити його у ФОРМІ: не йдемо звідти
    const stayCost = ctx.scValue(atP) + (holdsOwnThreatened ? W.stayOnOwnThreatened : 0) + W.stayNoise
    return neighborNodes(map, u).flatMap((to): Candidate[] => {
      const toP = provOf(to)
      if (mine.some((o) => o !== u && provOf(o.at) === toP) || ctx.blocked(to)) return []
      const order: Order = { type: 'move', unit: u.id, to }
      if (validateOrder(map, u, order, byId, friends) !== null) return []
      const d = dist[u.type].get(to) ?? Infinity
      const closer = Number.isFinite(d) && Number.isFinite(here) ? (here - d) * W.closer : 0
      const supporters = mine.filter((o) => o !== u && borders(o, toP)).length
      const attackPenalty = defenderAt(toP) && supporters === 0 ? W.noSupportAttack : 0
      const revenge = state.units.reduce((sum, x) => (provOf(x.at) === toP ? sum + grudgeOf(ctx.input.memory, x.owner) * W.revengeUnit : sum), 0)
      const toOwner = state.owners[toP]
      const onAllyLand = !!toOwner && toOwner !== power && areAllied(state, power, toOwner) && !ctx.betraying.includes(toOwner) ? W.allyLand : 0
      const score = ctx.scValue(toP) - onAllyLand + revenge + closer - (ctx.threat.get(toP) ?? 0) * W.threat - attackPenalty - stayCost + rng() * ctx.noise
      return [{ unit: u, order, to: toP, score }]
    })
  })

  const plan = new Map<string, Order>()
  const claimed = new Set<ProvinceId>()
  for (const c of candidates.sort((a, b) => b.score - a.score)) {
    if (c.score <= 0 || plan.has(c.unit.id) || claimed.has(c.to)) continue
    plan.set(c.unit.id, c.order)
    claimed.add(c.to)
  }

  // Юніти без ходу підтримують атаки союзників на зайняті провінції, інакше прикривають свій ЦС
  const moveTarget = (id: string): ProvinceId | undefined => {
    const o = plan.get(id)
    return o?.type === 'move' ? provOf(o.to) : undefined
  }
  const idle = mine.filter((u) => !plan.has(u.id))
  const attacks = [...plan.values()].filter((o): o is Extract<Order, { type: 'move' }> => o.type === 'move' && defenderAt(provOf(o.to)))
  const supportOrders = new Map<string, Order>()
  for (const u of shuffle(rng, idle)) {
    const attack = attacks.find((a) => a.unit !== u.id && borders(u, provOf(a.to)))
    const guarded = idle.find((o) => o !== u && !moveTarget(o.id) && state.owners[provOf(o.at)] === power && map.provinces[provOf(o.at)]?.supplyCenter && (ctx.threat.get(provOf(o.at)) ?? 0) > 0 && borders(u, provOf(o.at)))
    const order: Order | undefined = attack
      ? { type: 'supportMove', unit: u.id, target: attack.unit }
      : guarded ? { type: 'supportHold', unit: u.id, target: guarded.id } : undefined
    if (order && validateOrder(map, u, order, byId, friends) === null) supportOrders.set(u.id, order)
  }
  return mine.map((u) => plan.get(u.id) ?? supportOrders.get(u.id) ?? { type: 'hold', unit: u.id })
}

function retreatChoices(ctx: Ctx, rng: Rng): RetreatChoice[] {
  const { map, power, state } = ctx.input
  const friends = (a: string, b: string) => areFriends(state, a, b)
  const taken = new Set<ProvinceId>()
  return state.retreats
    .filter((r) => r.unit.owner === power)
    .flatMap((r) => {
      const score = (n: string): number => {
        const p = provOf(n)
        const own = state.owners[p] === power && map.provinces[p]?.supplyCenter ? W.retreatOwnSc : 0
        return ctx.scValue(p) + own - (ctx.threat.get(p) ?? 0) * W.threat + rng() * 0.3
      }
      const options = retreatOptions(map, state.units, r, friends).filter((n) => !taken.has(provOf(n)))
      const best = [...options].sort((a, b) => score(b) - score(a))[0]
      if (!best) return []
      taken.add(provOf(best))
      return [{ unit: r.unit.id, to: best }]
    })
}

/** Не більше третини юнітів флоти: решта армії */
const FLEET_SHARE = 3

function formChoices(ctx: Ctx, rng: Rng): { builds: Build[]; disbands: string[] } {
  const { map, power, state } = ctx.input
  const { excess, room } = formStatus(state, power)
  const own = state.units.filter((u) => u.owner === power)
  const targets = targetScs(map, state, power, ctx.betraying)
  const dist = { army: distanceToProvinces(map, 'army', targets), fleet: distanceToProvinces(map, 'fleet', targets) }
  const far = (u: Unit): number => dist[u.type].get(u.at) ?? 1000
  // Прибираємо найдальших від цілей (і недосяжних, напр. армії на острові)
  const disbands = shuffle(rng, own).sort((a, b) => far(b) - far(a)).slice(0, excess).map((u) => u.id)
  let fleets = own.filter((u) => u.type === 'fleet').length
  let total = own.length
  const slots = shuffle(rng, buildSlots(map, state, power)).sort((a, b) => (ctx.threat.get(b) ?? 0) - (ctx.threat.get(a) ?? 0))
  const builds = slots.slice(0, room).map((id): Build => {
    const node = map.provinces[id]?.type === 'coast' && (fleets + 1) * FLEET_SHARE <= total + 1 ? fleetNode(map, id) : undefined
    total++
    if (node) {
      fleets++
      return { owner: power, type: 'fleet', at: node }
    }
    return { owner: power, type: 'army', at: id }
  })
  return { builds, disbands }
}

/** Накази ходу «Середнього» з заданим рівнем випадковості: основа для кандидатів «Складного» */
export function mediumMoveOrders(input: BotInput, seed: number, noise: number): Order[] {
  return moveOrders(context(input, noise), createRng(seed))
}

/** Рівень «Середній»: цінує ЦС, обходить загрози, підтримує атаки на зайняті провінції й прикриває свої ЦС */
export const mediumBot: Bot = {
  diplomacy: (input) => decideAllyActions(input, MEDIUM_STYLE, createRng(input.seed)),
  treaties: (input) => decideTreatyActions(input, MEDIUM_STYLE, createRng(input.seed)),
  decide(input: BotInput): BotOutput {
    const rng = createRng(input.seed)
    const ctx = context(input)
    switch (input.state.phase) {
      case 'move':
        return { phase: 'move', orders: moveOrders(ctx, rng), betray: decideBetrayals(input, MEDIUM_STYLE) }
      case 'retreat':
        return { phase: 'retreat', choices: retreatChoices(ctx, rng) }
      case 'form':
        return { phase: 'form', ...formChoices(ctx, rng) }
      default:
        return { phase: 'none' }
    }
  }
}

