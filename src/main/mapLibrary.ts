import { mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { CustomMapInfo, MapAddResult } from '../shared/api'
import { isCustomMapId } from '../shared/customMap'
import { checkPlayable, checkTitle, parseMapBundle, parseMapBundleText, type MapBundle, type MapIssue } from '../shared/mapCheck'
import { customMapId } from './mapHash'

/** Файл бібліотеки: `<id>.json` */
interface LibraryFile {
  v: 1
  id: string
  title: string
  addedAt: number
  map: MapBundle['map']
  view: MapBundle['view']
}

export interface MapLibrary {
  list(): CustomMapInfo[]
  get(id: string): (MapBundle & { title: string }) | null
  add(text: string, title?: unknown): MapAddResult
  remove(id: string): void
}

const readJson = (path: string): unknown => {
  try {
    return JSON.parse(readFileSync(path, 'utf8'))
  } catch {
    return null
  }
}

/** Перша проблема карти: для вікна з помилкою достатньо її, повний список видно в редакторі */
const rejected = (issue: MapIssue): MapAddResult => ({ ok: false, error: 'Карта не пройшла перевірку', issue })

/** Власні карти користувача: по файлу на карту в теці `dir` (userData/maps) */
export function fileLibrary(dir: string): MapLibrary {
  mkdirSync(dir, { recursive: true })
  // id перевіряється перед кожним зверненням до диска: з нього будується ім'я файлу
  const slot = (id: string): string | null => (isCustomMapId(id) ? join(dir, `${id}.json`) : null)
  const readEntry = (id: string): LibraryFile | null => {
    const path = slot(id)
    const raw = path ? readJson(path) : null
    if (!raw || typeof raw !== 'object') return null
    const f = raw as Record<string, unknown>
    const parsed = parseMapBundle({ map: f['map'], view: f['view'] })
    if (f['v'] !== 1 || f['id'] !== id || typeof f['title'] !== 'string' || typeof f['addedAt'] !== 'number' || !parsed.ok) return null
    const { map, view } = parsed.bundle
    if (customMapId({ map, view }) !== id || checkPlayable(map, view).length > 0) return null
    return { v: 1, id, title: f['title'], addedAt: f['addedAt'], map, view }
  }
  return {
    list: () =>
      readdirSync(dir)
        .filter((f) => f.endsWith('.json'))
        .flatMap((f) => readEntry(f.slice(0, -5)) ?? [])
        .sort((a, b) => b.addedAt - a.addedAt)
        .map((e) => ({ id: e.id, title: e.title, powers: e.map.powers.length, provinces: e.map.provinces.length })),
    get: (id) => {
      const e = readEntry(id)
      return e ? { map: e.map, view: e.view, title: e.title } : null
    },
    add: (text, title) => {
      const parsed = parseMapBundleText(text)
      if (!parsed.ok) return rejected(parsed.issue)
      const { map, view } = parsed.bundle
      const problems = checkPlayable(map, view)
      if (problems[0]) return rejected(problems[0])
      const checked = checkTitle(title)
      if (!checked.ok) return rejected(checked.issue)
      const id = customMapId({ map, view })
      const path = slot(id)
      if (!path) return { ok: false, error: 'Некоректний id карти' }
      if (readEntry(id)) return { ok: true, id } // та сама карта вже є: назву не чіпаємо
      const entry: LibraryFile = { v: 1, id, title: checked.title ?? parsed.bundle.title ?? map.id, addedAt: Date.now(), map, view }
      try {
        writeFileSync(`${path}.tmp`, JSON.stringify(entry), 'utf8')
        renameSync(`${path}.tmp`, path)
      } catch (e) {
        return { ok: false, error: e instanceof Error ? e.message : 'Не вдалося зберегти карту' }
      }
      return { ok: true, id }
    },
    remove: (id) => {
      const path = slot(id)
      if (path) rmSync(path, { force: true })
    }
  }
}
