import { createHash } from 'node:crypto'
import type { MapDef } from '../core'
import { canonicalJson } from '../shared/customMap'
import type { MapView } from '../shared/maps'

/** Id власної карти за вмістом: `c-` + перші 16 hex SHA-256 від канонічного JSON { map, view } */
export const customMapId = (bundle: { map: MapDef; view: MapView }): string =>
  `c-${createHash('sha256').update(canonicalJson({ map: bundle.map, view: bundle.view })).digest('hex').slice(0, 16)}`
