import type { GameMap, Order, Unit } from '../core'
import { defaultOrder, moveOptions, orderKinds } from './orderDraft'

/** Гарячі клавіші за фізичною клавішею (`KeyboardEvent.code`), тож працюють в українській розкладці */
const ORDER_CODES: Record<string, Order['type']> = {
  KeyM: 'move',
  KeyR: 'relocate',
  KeyS: 'supportMove',
  KeyD: 'supportHold',
  KeyH: 'hold',
  KeyC: 'convoy'
}

/** Підпис клавіші наказу для кнопок і підказок */
export const HOTKEY_LABELS: Record<Order['type'], string> = {
  move: 'M',
  relocate: 'R',
  supportMove: 'S',
  supportHold: 'D',
  hold: 'H',
  convoy: 'C'
}

export type HotkeyAction =
  | { type: 'order'; kind: Order['type'] }
  | { type: 'nextUnit' }
  | { type: 'prevUnit' }
  | { type: 'cancel' }
  | { type: 'submit' }

export interface KeyInfo {
  code: string
  shift?: boolean
  ctrl?: boolean
  alt?: boolean
  meta?: boolean
}

/** Що означає натискання: дія чи null, якщо клавіша не гаряча */
export function hotkeyAction(k: KeyInfo): HotkeyAction | null {
  if (k.code === 'Enter' || k.code === 'NumpadEnter') return (k.ctrl || k.meta) && !k.alt && !k.shift ? { type: 'submit' } : null
  if (k.alt || k.ctrl || k.meta) return null
  if (k.code === 'Tab') return { type: k.shift ? 'prevUnit' : 'nextUnit' }
  if (k.code === 'Escape') return k.shift ? null : { type: 'cancel' }
  const kind = ORDER_CODES[k.code]
  return kind && !k.shift ? { type: 'order', kind } : null
}

/** Поле вводу: там клавіші друкують текст, гарячі клавіші вимкнені */
export function isTypingTarget(el: { tagName?: string; isContentEditable?: boolean } | null): boolean {
  if (!el) return false
  return el.isContentEditable === true || ['INPUT', 'TEXTAREA', 'SELECT'].includes((el.tagName ?? '').toUpperCase())
}

/**
 * Tab перехоплюємо лише коли фокус ні на чому (тіло сторінки) або на самій карті:
 * на кнопках, посиланнях і юнітах Tab лишається звичайним переходом фокусу.
 */
export function tabIsOurs(el: { tagName?: string } | null): boolean {
  const tag = (el?.tagName ?? 'BODY').toUpperCase()
  return tag === 'BODY' || tag === 'SVG'
}

/** Наступний (dir 1) чи попередній (-1) юніт без наказу після `current`, по колу. null, якщо таких нема */
export function nextUnitWithoutOrder(units: Unit[], drafts: Record<string, Order>, current: string | null, dir: 1 | -1): string | null {
  const free = units.filter((u) => !drafts[u.id] || u.id === current)
  const from = free.findIndex((u) => u.id === current)
  const rest = free.filter((u) => u.id !== current)
  if (!rest.length) return null
  if (from < 0) return (dir === 1 ? rest[0] : rest[rest.length - 1])!.id
  // `rest` починається одразу після поточного, бо `free` зберігає порядок: розвертаємо по колу
  const ring = [...free.slice(from + 1), ...free.slice(0, from)]
  return (dir === 1 ? ring[0] : ring[ring.length - 1])!.id
}

export interface HotkeyContext {
  map: GameMap
  /** Усі юніти на карті */
  units: Unit[]
  /** Юніти, якими керує гравець, у порядку обходу Tab */
  mine: Unit[]
  drafts: Record<string, Order>
  selected: string | null
  friends?: (a: string, b: string) => boolean
}

export interface HotkeyResult {
  drafts?: Record<string, Order>
  selected?: string | null
}

/** Результат гарячої клавіші для чернеток і вибору; null, якщо клавіша тут нічого не робить (подія лишається браузеру) */
export function runHotkey(action: HotkeyAction, ctx: HotkeyContext): HotkeyResult | null {
  const unit = ctx.mine.find((u) => u.id === ctx.selected)
  switch (action.type) {
    case 'nextUnit':
    case 'prevUnit': {
      const id = nextUnitWithoutOrder(ctx.mine, ctx.drafts, ctx.selected, action.type === 'nextUnit' ? 1 : -1)
      return id ? { selected: id } : null
    }
    case 'cancel': {
      if (!unit) return null
      const order = ctx.drafts[unit.id]
      // Спершу скасовуємо режим вибору підтримуваного, потім сам вибір
      if (order?.type === 'supportMove' && !order.target) return { drafts: { ...ctx.drafts, [unit.id]: { type: 'hold', unit: unit.id } } }
      return { selected: null }
    }
    case 'order': {
      if (!unit) return null
      const current = ctx.drafts[unit.id]?.type ?? 'hold'
      if (!orderKinds(ctx.map, ctx.units, unit, current, ctx.drafts, ctx.friends).includes(action.kind)) return null
      if (action.kind === 'move' && moveOptions(ctx.map, unit, ctx.units, ctx.drafts).length === 0) return null
      return { drafts: { ...ctx.drafts, [unit.id]: defaultOrder(ctx.map, ctx.units, unit, action.kind, ctx.drafts, ctx.friends) } }
    }
    case 'submit':
      return null
  }
}
