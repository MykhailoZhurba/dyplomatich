import type { PowerId } from '../core'

/** Кнопки союзу («Оголосити», «Розірвати зараз», зрада) бачить лише сторона союзу; у одиночній грі це людина. Локальна гра на одному ПК керує всіма. */
export const allianceControls = (human: PowerId | undefined, s: { a: PowerId; b: PowerId }): boolean =>
  human === undefined || s.a === human || s.b === human

/** Зрада в одиночній грі: лише пари, де є людина (захист від старої чернетки з чужою парою) */
export const betrayalPairs = <T extends readonly [PowerId, PowerId]>(human: PowerId | undefined, pairs: readonly T[]): T[] =>
  human === undefined ? [...pairs] : pairs.filter(([a, b]) => a === human || b === human)
