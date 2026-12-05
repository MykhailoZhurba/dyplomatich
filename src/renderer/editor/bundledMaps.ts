import type { MapDef } from '../../core'
import demoDef from '../../../maps/demo/map.json'
import europeDef from '../../../maps/europe/map.json'
import { MAPS } from '../mapData'
import type { EditorDoc } from './mapEdit'

const DEFS: Record<string, MapDef> = {
  demo: demoDef as unknown as MapDef,
  europe: europeDef as unknown as MapDef
}

export const bundledMapTitles = (): [string, string][] => Object.entries(MAPS).map(([id, m]) => [id, m.title])

/** Свіжа копія вбудованої карти для редагування (оригінал не чіпаємо) */
export function bundledDoc(id: string): EditorDoc {
  return { map: structuredClone(DEFS[id]!), view: structuredClone(MAPS[id]!.view) }
}
