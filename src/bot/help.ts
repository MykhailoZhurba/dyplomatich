import type { Order, PowerId, ProvinceId } from '../core'
import { areAllied, neighborProvinces, provOf } from '../core'
import { holdsGrudge } from './memory'
import type { BotInput } from './types'

/** Прохання людини до бота: підтримати атаку юніта `unit` на `to` або (без `to`) його оборону */
export interface HelpRequest {
  from: PowerId
  unit: string
  to?: ProvinceId
}

export type HelpReply = 'yes' | 'no' | 'notAlly'

/**
 * Відповідь бота. `order` це наказ його юніта на заміну плану.
 * `yes` без наказу означає обіцянку, яку бот не виконає, бо цього ходу зраджує прохача.
 */
export interface HelpAnswer {
  reply: HelpReply
  order: Order | null
}

/** Що бот уже вирішив на цю фазу */
export interface BotPlan {
  orders: readonly Order[]
  betray: readonly PowerId[]
}

/** Накази, від яких бот не відмовиться заради прохання: рух і конвой. Стояння й підтримки віддасть */
const SPARE_RANK: Partial<Record<Order['type'], number>> = { hold: 0, supportHold: 1, supportMove: 2 }

const isMove = (o: Order | undefined): o is Extract<Order, { type: 'move' | 'relocate' }> => o?.type === 'move' || o?.type === 'relocate'

/**
 * Бот вирішує, чи допоможе: лише союзнику, лише вільним юнітом поруч із ціллю
 * і не проти себе чи своїх союзників. `taken` це його юніти, вже обіцяні іншим проханням.
 */
export function answerHelp(input: BotInput, req: HelpRequest, plan: BotPlan, taken: ReadonlySet<string> = new Set()): HelpAnswer {
  const { map, power, state } = input
  const no: HelpAnswer = { reply: 'no', order: null }
  const asker = state.units.find((u) => u.id === req.unit && u.owner === req.from)
  if (req.from === power) return no
  // в тумані бот не бачить юніт не-союзника: відповідь та сама, що й у відкритій грі
  if (!areAllied(state, power, req.from)) return asker || state.options?.fog ? { reply: 'notAlly', order: null } : no
  if (!asker) return no
  // «Ветеран» не допомагає тому, хто його зрадив чи вибив його юніт, доки образа не згасне
  if (holdsGrudge(input.memory, req.from)) return no
  const target = req.to ?? provOf(asker.at)
  if (req.to) {
    if (!map.provinces[req.to] || req.to === provOf(asker.at)) return no
    const friendly = (p: PowerId) => p === power || (p !== req.from && areAllied(state, power, p))
    if (state.owners[req.to] === power || state.units.some((u) => provOf(u.at) === req.to && friendly(u.owner))) return no
  }
  const planned = new Map(plan.orders.map((o) => [o.unit, o]))
  const rank = (id: string) => SPARE_RANK[planned.get(id)?.type ?? 'hold']
  const helper = state.units
    .filter((u) => u.owner === power && u.id !== asker.id && !taken.has(u.id) && rank(u.id) !== undefined)
    .filter((u) => provOf(u.at) !== target && neighborProvinces(map, u).includes(target))
    .sort((a, b) => (rank(a.id) ?? 0) - (rank(b.id) ?? 0))[0]
  if (!helper) return no
  if (plan.betray.includes(req.from)) return { reply: 'yes', order: null }
  return {
    reply: 'yes',
    order: req.to ? { type: 'supportMove', unit: helper.id, target: asker.id } : { type: 'supportHold', unit: helper.id, target: asker.id }
  }
}

/** Обіцяна допомога: прохання і наказ бота, що його виконує */
export interface Pledge {
  req: HelpRequest
  order: Order
}

/**
 * Перед розрахунком: наказ бота замінюється обіцяним, лише якщо прохач справді зробив те, про що просив
 * (пішов у названу провінцію або лишився на місці). Інакше бот виконує свій план.
 */
export function applyPledges(orders: readonly Order[], pledges: readonly Pledge[]): Order[] {
  const byUnit = new Map(orders.map((o) => [o.unit, o]))
  for (const { req, order } of pledges) {
    const own = byUnit.get(req.unit)
    const kept = req.to ? isMove(own) && provOf(own.to) === req.to : !isMove(own)
    if (kept) byUnit.set(order.unit, order)
  }
  return [...byUnit.values()]
}
