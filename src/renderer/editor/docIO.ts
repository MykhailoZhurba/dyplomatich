import type { MapDef } from '../../core'
import type { MapView } from '../mapData'
import type { EditorDoc } from './mapEdit'
import { parseMapBundleText } from '../../shared/mapCheck'
import { issueText } from '../mapIssues'

export { MAP_FILE_MAX_BYTES } from '../../shared/mapFile'

/** map.json: відступ в 1 пробіл, як у maps/<id>/map.json */
export const formatMapJson = (map: MapDef): string => `${JSON.stringify(map, null, 1)}\n`

/** view.json: заголовок і кожна провінція на окремому рядку, як у maps/europe/view.json */
export function formatViewJson(view: MapView): string {
  const rows = Object.entries(view.geometry).map(([id, g]) => `${JSON.stringify(id)}:${JSON.stringify(g)}`)
  return `{\n"width":${view.width},\n"height":${view.height},\n"powers":${JSON.stringify(view.powers)},\n"geometry":{\n${rows.join(',\n')}\n}\n}\n`
}

/** Єдиний файл редактора: { "map": …, "view": … } */
export const formatBundle = (doc: EditorDoc, title?: string): string => `${JSON.stringify({ ...(title ? { title } : {}), map: doc.map, view: doc.view }, null, 1)}\n`

type Parsed = { ok: true; doc: EditorDoc } | { ok: false; error: string }

/** Розбирає й перевіряє файл редактора. Лише дані: нічого з файлу не виконується. */
export function parseBundle(text: string): Parsed {
  const r = parseMapBundleText(text)
  return r.ok ? { ok: true, doc: { map: r.bundle.map, view: r.bundle.view } } : { ok: false, error: issueText(r.issue) }
}
