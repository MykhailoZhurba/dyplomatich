import { buildMap, type GameMap, type MapDef } from '../core'
import mapDef from '../../maps/demo/map.json'
import viewData from '../../maps/demo/view.json'

export interface ProvinceGeometry {
  path: string
  label: [number, number]
  unit: [number, number]
  sc: [number, number]
}

export interface MapView {
  width: number
  height: number
  powers: Record<string, { name: string; color: string }>
  geometry: Record<string, ProvinceGeometry>
}

export const demoMap: GameMap = buildMap(mapDef as MapDef)
export const demoView = viewData as unknown as MapView
