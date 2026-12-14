import british from './assets/city-british.png?inline'
import french from './assets/city-french.png?inline'
import german from './assets/city-german.png?inline'
import gabled from './assets/city-gabled.png?inline'
import baroque from './assets/city-baroque.png?inline'
import mediterranean from './assets/city-mediterranean.png?inline'
import ottoman from './assets/city-ottoman.png?inline'
import russian from './assets/city-russian.png?inline'
import nordic from './assets/city-nordic.png?inline'

/** Архітектурні стилі міст (спрайти з tools/render-sprites.mjs) */
export const CITY_IMAGES = { british, french, german, gabled, baroque, mediterranean, ottoman, russian, nordic }
export type CityStyle = keyof typeof CITY_IMAGES

/** Стиль міста за id провінції: британська цегла, французька катедра, німецький фахверк, голландські фронтони, барокові бані,
 *  середземноморська черепиця, османські мінарети, російські цибулини, скандинавські дерев'яні будинки */
export const CITY_STYLE: Record<string, CityStyle> = {
  edinburgh: 'british', liverpool: 'british', midlands: 'british', london: 'british',
  bretagne: 'french', paris: 'french', bordeaux: 'french',
  berlin: 'german', munich: 'german', pomerania: 'german',
  amsterdam: 'gabled', brussels: 'gabled', hamburg: 'gabled', copenhagen: 'gabled',
  prague: 'baroque', vienna: 'baroque', budapest: 'baroque', zagreb: 'baroque',
  marseille: 'mediterranean', venice: 'mediterranean', rome: 'mediterranean', naples: 'mediterranean', calabria: 'mediterranean',
  lisbon: 'mediterranean', madrid: 'mediterranean', athens: 'mediterranean',
  belgrade: 'ottoman', sofia: 'ottoman', bucharest: 'ottoman', istanbul: 'ottoman', izmir: 'ottoman', ankara: 'ottoman', konya: 'ottoman', tunis: 'ottoman',
  warsaw: 'russian', petersburg: 'russian', moscow: 'russian', rostov: 'russian',
  norway: 'nordic', sweden: 'nordic'
}

/** Спрайт міста; для провінцій поза таблицею (інші карти) німецький стиль */
export const cityImage = (province: string): string => CITY_IMAGES[CITY_STYLE[province] ?? 'german']
