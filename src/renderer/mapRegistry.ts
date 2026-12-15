import { useEffect, useSyncExternalStore } from 'react'
import { buildMap, type MapDef } from '../core'
import type { CustomMapInfo, MapAddResult } from '../shared/api'
import { isCustomMapId } from '../shared/customMap'
import type { LocalSave } from './localSave'
import { issueText } from './mapIssues'
import { mapTitle, tr } from './i18n'
import { MAPS, type GameMapPack, type MapView } from '../shared/maps'

/** Реєстр карт: вбудовані з `MAPS`, власні з бібліотеки в main (список при старті, повні карти ліниво), карти зі збережених партій */

let list: CustomMapInfo[] = []
let listRequested = false
let version = 0
/** Кеш повних власних карт; `null` означає «не вдалося завантажити» */
const cache = new Map<string, GameMapPack | null>()
const loading = new Set<string>()
const listeners = new Set<() => void>()

const changed = (): void => {
  version++
  listeners.forEach((l) => l())
}
const subscribe = (cb: () => void): (() => void) => {
  listeners.add(cb)
  return () => listeners.delete(cb)
}

/** Чи є в цьому запуску бібліотека власних карт (лише в Electron) */
export const hasMapLibrary = (): boolean => typeof window !== 'undefined' && !!window.mapLibrary

/** Будує пакет власної карти з опису (`buildMap` один раз) */
export const makeCustomPack = (title: string, def: MapDef, view: MapView): GameMapPack => ({ title, def, map: buildMap(def), view })

/** Кладе карту в кеш, напр. карту зі збереженої партії; наявну не перезаписує */
export function registerPack(id: string, pack: GameMapPack): void {
  if (MAPS[id] || cache.get(id)) return
  cache.set(id, pack)
  changed()
}

/** Оновлює список власних карт із main (після імпорту, додавання, видалення) */
export async function refreshMapList(): Promise<void> {
  listRequested = true
  const api = window.mapLibrary
  if (!api) return
  try {
    list = await api.list()
  } catch {
    list = []
  }
  changed()
}

/** Пакет карти, що вже відомий: вбудований або в кеші */
export const getMapPack = (id: string): GameMapPack | undefined => MAPS[id] ?? cache.get(id) ?? undefined

async function loadPack(id: string): Promise<void> {
  const api = window.mapLibrary
  if (!api || cache.has(id) || loading.has(id) || !isCustomMapId(id)) return
  loading.add(id)
  try {
    const r = await api.get(id)
    cache.set(id, r.ok ? makeCustomPack(r.title, r.map, r.view) : null)
  } catch {
    cache.set(id, null)
  }
  loading.delete(id)
  changed()
}

/** Пакет карти за id: готовий, 'loading' (власна карта ще підвантажується) або null (карти немає) */
export function useMapPack(id: string): GameMapPack | 'loading' | null {
  useSyncExternalStore(subscribe, () => version)
  useEffect(() => void loadPack(id), [id])
  const known = MAPS[id] ?? cache.get(id)
  if (known) return known
  if (cache.get(id) === null || !isCustomMapId(id) || !hasMapLibrary()) return null
  return 'loading'
}

/** Список власних карт (порожній без бібліотеки); перше використання підвантажує його з main */
export function useCustomMaps(): CustomMapInfo[] {
  useSyncExternalStore(subscribe, () => version)
  useEffect(() => {
    if (!listRequested) void refreshMapList()
  }, [])
  return list
}

/** Назва карти для показу: вбудована з перекладу, власна з бібліотеки чи кешу, інакше `fallback` або id */
export function mapLabel(id: string, fallback?: string): string {
  if (MAPS[id]) return mapTitle(id)
  return list.find((m) => m.id === id)?.title ?? cache.get(id)?.title ?? fallback ?? id
}

/** Текст помилки з відповіді main для користувача (з коду проблеми, якщо він є) */
export const addErrorText = (r: Extract<MapAddResult, { ok: false }>): string => (r.issue ? issueText(r.issue) : tr(r.error))

/** Імпорт карти з файлу через діалог main. `id` відсутній, якщо діалог закрито */
export async function importMap(): Promise<MapAddResult> {
  const api = window.mapLibrary
  if (!api) return { ok: false, error: 'Бібліотека карт недоступна' }
  const r = await api.import()
  if (r.ok) await refreshMapList()
  return r
}

/** Додає карту з тексту файлу редактора */
export async function addMap(text: string, title: string): Promise<MapAddResult> {
  const api = window.mapLibrary
  if (!api) return { ok: false, error: 'Бібліотека карт недоступна' }
  const r = await api.add({ text, title })
  if (r.ok) await refreshMapList()
  return r
}

export async function removeMap(id: string): Promise<void> {
  await window.mapLibrary?.remove(id)
  cache.delete(id)
  await refreshMapList()
}

const embedded = new WeakMap<GameMapPack, NonNullable<LocalSave['customMap']>>()

/** Карта для вбудови в збереження партії: лише власні (один і той самий об'єкт для того самого пакета) */
export function customMapOf(id: string, pack: GameMapPack): LocalSave['customMap'] {
  if (!isCustomMapId(id) || !pack.def) return undefined
  let c = embedded.get(pack)
  if (!c) embedded.set(pack, (c = { title: pack.title, map: pack.def, view: pack.view }))
  return c
}
