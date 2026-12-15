import { buildMap, type GameMap, type MapDef } from '../core'
import demoDef from '../../maps/demo/map.json'
import demoViewData from '../../maps/demo/view.json'
import europeDef from '../../maps/europe/map.json'
import europeViewData from '../../maps/europe/view.json'

export interface ProvinceGeometry {
  path: string
  label: [number, number]
  unit: [number, number]
  sc: [number, number]
  /** Розмір підпису: дрібні провінції мають менший шрифт */
  fs?: number
  /** Поворот підпису в градусах і довжина тексту (textLength) */
  rot?: number
  tl?: number
}

export interface MapView {
  width: number
  height: number
  powers: Record<string, { name: string; nameEn?: string; color: string }>
  geometry: Record<string, ProvinceGeometry>
}

export interface GameMapPack {
  title: string
  /** Опис карти для збереження разом з партією: лише в власних карт */
  def?: MapDef
  map: GameMap
  view: MapView
}

/** Усі карти, вбудовані в застосунок. Ключ це id карти, який хост передає гравцям. */
export const MAPS: Record<string, GameMapPack> = {
  demo: { title: 'Демо (7×7, 2 держави)', map: buildMap(demoDef as MapDef), view: demoViewData as unknown as MapView },
  europe: { title: 'Європа (7 держав)', map: buildMap(europeDef as MapDef), view: europeViewData as unknown as MapView }
}
export const DEFAULT_MAP_ID = 'europe'
export const isMapId = (x: unknown): x is string => typeof x === 'string' && Object.hasOwn(MAPS, x)
