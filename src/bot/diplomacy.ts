import type { PowerId } from '../core'
import { areAllied, neighborProvinces, provOf, scCount } from '../core'
import type { Rng } from './rng'
import type { AllyAction, BotInput, TreatyAction } from './types'

/** Як охоче бот укладає союзи й чи зраджує. Рівні відрізняються лише цими числами */
export interface DiplomacyStyle {
  /** Шанс прийняти прийнятну пропозицію */
  accept: number
  /** Шанс запропонувати союз за хід */
  propose: number
  betray: boolean
}

export const EASY_STYLE: DiplomacyStyle = { accept: 0.85, propose: 0.15, betray: false }
export const MEDIUM_STYLE: DiplomacyStyle = { accept: 0.95, propose: 0.6, betray: true }

const MAX_ALLIES = 2
/** Союзник, що вдвічі сильніший за нас і вже має багато ЦС, вважається загрозою */
const THREAT_RATIO = 1.8
const THREAT_MIN_SC = 8

/** Чи прийме бот союз (чи договір) від держави з `theirs` ЦС, маючи `count` союзників і `mine` ЦС */
const acceptable = (count: number, theirs: number, mine: number): boolean => count < MAX_ALLIES && theirs <= mine * 2.2 + 3

const alive = ({ map, state }: BotInput, power: PowerId): PowerId[] => map.powers.filter((p) => p !== power && !state.eliminated.includes(p))

/** Відповіді на пропозиції та, можливо, власна пропозиція сусіду */
export function decideAllyActions(input: BotInput, style: DiplomacyStyle, rng: Rng): AllyAction[] {
  const { map, power, state } = input
  const sc = (p: PowerId) => scCount(map, state.owners, p)
  const mine = sc(power)
  const allies = alive(input, power).filter((p) => areAllied(state, power, p))
  const actions: AllyAction[] = []
  let count = allies.length
  for (const pr of state.proposals.filter((x) => x.to === power)) {
    const fine = acceptable(count, sc(pr.from), mine)
    if (fine && rng() < style.accept) {
      actions.push({ action: 'accept', other: pr.from })
      count++
    } else {
      actions.push({ action: 'decline', other: pr.from })
    }
  }
  if (style.propose > 0 && count < MAX_ALLIES && rng() < style.propose) {
    const asked = new Set(state.proposals.flatMap((x) => (x.from === power ? [x.to] : x.to === power ? [x.from] : [])))
    const neighbours = new Set(
      state.units.filter((u) => u.owner === power).flatMap((u) => neighborProvinces(map, u)).flatMap((p) => state.units.filter((x) => provOf(x.at) === p).map((x) => x.owner))
    )
    const options = alive(input, power).filter((p) => neighbours.has(p) && !asked.has(p) && !areAllied(state, power, p) && sc(p) <= mine * 1.5 + 1)
    const target = options[Math.floor(rng() * options.length)]
    if (target) actions.push({ action: 'propose', other: target })
  }
  return actions
}

/** З ким розірвати союз разом із наказами: з союзником, що став загрозливо сильним */
export function decideBetrayals(input: BotInput, style: DiplomacyStyle): PowerId[] {
  if (!style.betray) return []
  const { map, power, state } = input
  const mine = scCount(map, state.owners, power)
  return alive(input, power).filter((p) => {
    const sc = scCount(map, state.owners, p)
    return areAllied(state, power, p) && sc >= THREAT_MIN_SC && sc > mine * THREAT_RATIO
  })
}

/** Відповіді на пропозиції договорів: приймає, якщо прийняв би союз із цією державою (чинний союзник теж підходить) */
export function decideTreatyActions(input: BotInput, style: DiplomacyStyle, rng: Rng): TreatyAction[] {
  const { map, power, state } = input
  const sc = (p: PowerId) => scCount(map, state.owners, p)
  const count = alive(input, power).filter((p) => areAllied(state, power, p)).length
  return (state.treaties ?? [])
    .filter((t) => t.status === 'proposed' && t.proposedBy !== power && (t.a === power || t.b === power))
    .map((t): TreatyAction => {
      const from = t.proposedBy
      const fine = areAllied(state, power, from) || acceptable(count, sc(from), sc(power))
      return { action: fine && rng() < style.accept ? 'accept' : 'decline', id: t.id }
    })
}
