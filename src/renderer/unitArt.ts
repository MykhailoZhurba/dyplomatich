import type { PowerId, UnitType } from '../core'

/**
 * Вигляд піхоти й кораблів семи держав 1914 року. Кожна картинка це смуга з `FRAMES` квадратних кадрів
 * (`tools/render-sprites.mjs`): перші чотири для спокою, решта для руху.
 */
const images = (glob: Record<string, string>): Record<string, string> =>
  Object.fromEntries(Object.entries(glob).map(([path, url]) => [path.replace(/^.*\/|\.png$/g, ''), url]))

const ARMIES = images(import.meta.glob<string>('./assets/units/*.png', { eager: true, query: '?inline', import: 'default' }))
const FLEETS = images(import.meta.glob<string>('./assets/ships/*.png', { eager: true, query: '?inline', import: 'default' }))

export const FRAMES = 8
/** Держави, що мають свої моделі, у сталому порядку */
export const NATIONS = ['GBR', 'FRA', 'GER', 'AUH', 'ITA', 'OTT', 'RUS'] as const
export type Nation = (typeof NATIONS)[number]

/**
 * Чиї моделі має держава. Вбудовані держави мають свої, а держави власних карт по черзі отримують ще не зайняті
 * на цій карті, тож до семи держав усі різні.
 */
export function nationOf(power: PowerId, powers: readonly PowerId[]): Nation {
  const own = NATIONS.find((n) => n === power)
  if (own) return own
  const free = NATIONS.filter((n) => !powers.includes(n))
  const pool = free.length ? free : NATIONS
  const at = powers.filter((p) => !NATIONS.some((n) => n === p)).indexOf(power)
  return pool[Math.max(0, at) % pool.length]!
}

export const unitSheet = (type: UnitType, nation: Nation): string => (type === 'army' ? ARMIES : FLEETS)[nation]!
