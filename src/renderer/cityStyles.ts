import type { GameMap, Province } from '../core'
import { nationOf, type Nation } from './unitArt'

/** Міста на ТЦК (спрайти з tools/render-sprites.mjs, моделі в tools/sprites/cities.mjs) */
const CITY_IMAGES: Record<string, string> = Object.fromEntries(
  Object.entries(import.meta.glob<string>('./assets/cities/*.png', { eager: true, query: '?inline', import: 'default' }))
    .map(([path, url]) => [path.replace(/^.*\/|\.png$/g, ''), url])
)

/** Звичайне місто держави */
const NATION_CITY: Record<Nation, string> = { GBR: 'british', FRA: 'french', GER: 'german', AUH: 'austrian', ITA: 'italian', OTT: 'ottoman', RUS: 'russian' }

/** Міста з власною пам'яткою за id провінції: столиці держав і нейтральні країни вбудованої карти */
export const LANDMARKS: Record<string, string> = {
  london: 'london', paris: 'paris', berlin: 'berlin', vienna: 'vienna', rome: 'rome', istanbul: 'istanbul', moscow: 'moscow', petersburg: 'petersburg',
  amsterdam: 'amsterdam', brussels: 'brussels', copenhagen: 'copenhagen', norway: 'norway', sweden: 'sweden', lisbon: 'lisbon', madrid: 'madrid',
  belgrade: 'belgrade', sofia: 'sofia', bucharest: 'bucharest', athens: 'athens', tunis: 'tunis'
}

/** Нейтральні міста власних карт: вигляд за id, щоб він не мінявся між запусками */
const NEUTRAL = ['brussels', 'sweden', 'madrid', 'belgrade', 'bucharest', 'tunis']
const hash = (s: string): number => [...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7)

/** Стиль міста за місцем, а не за поточним власником: захоплений Париж лишається Парижем, власника показує зірка */
export function cityStyle(map: GameMap, p: Province): string {
  const landmark = Object.hasOwn(LANDMARKS, p.id) ? LANDMARKS[p.id] : undefined
  if (landmark) return landmark
  if (p.initialOwner) return NATION_CITY[nationOf(p.initialOwner, map.powers)]
  return NEUTRAL[hash(p.id) % NEUTRAL.length]!
}

export const cityImage = (map: GameMap, p: Province): string => CITY_IMAGES[cityStyle(map, p)]!
