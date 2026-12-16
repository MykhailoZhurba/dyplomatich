import type { PowerId } from '../core'
import { areAllied, neighborProvinces, provOf, scCount } from '../core'
import { holdsGrudge } from './memory'
import type { Rng } from './rng'
import type { AllyAction, BotInput, TreatyAction } from './types'

/** Як охоче бот укладає союзи й чи зраджує. Рівні відрізняються лише цими числами */
export interface DiplomacyStyle {
  /** Шанс прийняти прийнятну пропозицію */
  accept: number
  /** Шанс запропонувати союз за хід */
  propose: number
  betray: boolean
  /** Розрахунковий стиль («Ветеран»): зраджує, лише якщо виграє стільки ЦС, і бере в союзники слабших сусідів */
  calculating?: { minGain: number; minGainWeaker: number }
}

export const EASY_STYLE: DiplomacyStyle = { accept: 0.85, propose: 0.15, betray: false }
export const MEDIUM_STYLE: DiplomacyStyle = { accept: 0.95, propose: 0.6, betray: true }
/** Слабшого союзника тримає, доки зрада не дасть 4 ЦС; рівного чи сильнішого зраджує вже за 2 */
export const VETERAN_STYLE: DiplomacyStyle = { accept: 0.9, propose: 0.5, betray: true, calculating: { minGain: 2, minGainWeaker: 4 } }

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
    const fine = acceptable(count, sc(pr.from), mine) && !holdsGrudge(input.memory, pr.from)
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
    const options = alive(input, power).filter(
      (p) => neighbours.has(p) && !asked.has(p) && !areAllied(state, power, p) && sc(p) <= mine * 1.5 + 1 && !holdsGrudge(input.memory, p)
    )
    // Розрахунковий бот пропонує найслабшому сусіду, решта навмання
    const target = style.calculating ? [...options].sort((a, b) => sc(a) - sc(b))[0] : options[Math.floor(rng() * options.length)]
    if (target) actions.push({ action: 'propose', other: target })
  }
  return actions
}

/**
 * Скільки ЦС союзника бот міг би забрати зрадою цього ходу: ЦС союзника, до якого підступають його юніти,
 * а юніт союзника там не стоїть або атакуючих більше, ніж може його прикрити (1 + сусіди союзника).
 */
export function betrayalGain({ map, power, state }: BotInput, ally: PowerId): number {
  const mine = state.units.filter((u) => u.owner === power)
  const theirs = state.units.filter((u) => u.owner === ally)
  return Object.values(map.provinces).filter((pr) => {
    if (!pr.supplyCenter || state.owners[pr.id] !== ally) return false
    const attackers = mine.filter((u) => provOf(u.at) !== pr.id && neighborProvinces(map, u).includes(pr.id)).length
    if (attackers === 0) return false
    const standing = theirs.some((u) => provOf(u.at) === pr.id)
    const support = theirs.filter((u) => provOf(u.at) !== pr.id && neighborProvinces(map, u).includes(pr.id)).length
    return !standing || attackers > 1 + support
  }).length
}

/** З ким розірвати союз разом із наказами: з союзником, що став загрозливо сильним, а в розрахункового бота ще й коли зрада вигідна */
export function decideBetrayals(input: BotInput, style: DiplomacyStyle): PowerId[] {
  if (!style.betray) return []
  const { map, power, state } = input
  const mine = scCount(map, state.owners, power)
  return alive(input, power).filter((p) => {
    if (!areAllied(state, power, p)) return false
    const sc = scCount(map, state.owners, p)
    if (sc >= THREAT_MIN_SC && sc > mine * THREAT_RATIO) return true
    if (!style.calculating) return false
    const need = sc < mine ? style.calculating.minGainWeaker : style.calculating.minGain
    return betrayalGain(input, p) >= need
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
      const fine = !holdsGrudge(input.memory, from) && (areAllied(state, power, from) || acceptable(count, sc(from), sc(power)))
      return { action: fine && rng() < style.accept ? 'accept' : 'decline', id: t.id }
    })
}
