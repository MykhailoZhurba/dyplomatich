import type { Clause, GameMap, PowerId, Treaty } from '../core'
import { MAX_CLAUSES, MAX_NON_AGGRESSION_SPAN } from '../core'

/** Ненапад за замовчуванням: на стільки ходів уперед */
export const DEFAULT_NON_AGGRESSION_TURNS = 4

const same = (a: Clause, b: Clause): boolean =>
  a.t === 'nonAggression' ? b.t === 'nonAggression' && a.until === b.until : b.t === 'claim' && a.province === b.province && a.by === b.by

/** Додає пункт до чернетки договору: без повторів і не більше ліміту. Чернетка не змінюється, повертається нова */
export function addClause(draft: readonly Clause[], clause: Clause): Clause[] {
  if (draft.length >= MAX_CLAUSES || draft.some((c) => same(c, clause))) return [...draft]
  return [...draft, clause]
}

export const removeClause = (draft: readonly Clause[], index: number): Clause[] => draft.filter((_, i) => i !== index)

/** Чи ненапад «до ходу N» припустимий зараз */
export const validUntil = (until: number, turn: number): boolean => Number.isInteger(until) && until >= turn && until <= turn + MAX_NON_AGGRESSION_SPAN

/** Провінції, які можна взяти в претензію: суходіл і узбережжя, без непрохідних, за назвою */
export function claimableProvinces(map: GameMap, name: (p: { name: string; nameEn?: string }) => string): { id: string; name: string }[] {
  return Object.values(map.provinces)
    .filter((p) => p.type !== 'water' && !p.impassable)
    .map((p) => ({ id: p.id, name: name(p) }))
    .sort((a, b) => a.name.localeCompare(b.name))
}

export interface TreatyGroups {
  /** Пропозиції, на які ми маємо відповісти */
  incoming: Treaty[]
  /** Наші пропозиції, що чекають відповіді */
  outgoing: Treaty[]
  active: Treaty[]
}

/** Розкладає видимі гравцеві договори на групи для панелі */
export function groupTreaties(me: PowerId, visible: readonly Treaty[]): TreatyGroups {
  const mine = visible.filter((t) => t.a === me || t.b === me)
  return {
    incoming: mine.filter((t) => t.status === 'proposed' && t.proposedBy !== me),
    outgoing: mine.filter((t) => t.status === 'proposed' && t.proposedBy === me),
    active: visible.filter((t) => t.status === 'active')
  }
}
