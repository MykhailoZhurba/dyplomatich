import type { Order } from '../core'

const same = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b)

/**
 * Узгоджує чернетку з тим, що щойно здала інша людина цієї держави. `prev` і `next`: що було здано до й після.
 * Міняється лише те, чого ви самі не чіпали; ваша нездана правка лишається й переможе, якщо ви здасте її пізніше.
 */
export function mergeTeamDraft<T>(draft: Readonly<Record<string, T>>, prev: Readonly<Record<string, T>>, next: Readonly<Record<string, T>>): Record<string, T> {
  const out: Record<string, T> = { ...draft }
  for (const id of new Set([...Object.keys(prev), ...Object.keys(next)])) {
    if (same(prev[id], next[id]) || (id in draft && !same(draft[id], prev[id]))) continue
    const value = next[id]
    if (value === undefined) delete out[id]
    else out[id] = value
  }
  return out
}

/** Те саме для списку (зради, розпуск): незмінений вами список замінюється новим */
export const mergeTeamList = (draft: string[], prev: readonly string[], next: readonly string[]): string[] =>
  same(prev, next) || !same([...draft].sort(), [...prev].sort()) ? draft : [...next]

export const byUnit = (orders: readonly Order[]): Record<string, Order> => Object.fromEntries(orders.map((o) => [o.unit, o]))
