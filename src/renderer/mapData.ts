import { MAPS } from '../shared/maps'

export type { ProvinceGeometry, MapView } from '../shared/maps'
export { MAPS, DEFAULT_MAP_ID } from '../shared/maps'

export const demoMap = MAPS['demo']!.map
export const demoView = MAPS['demo']!.view
