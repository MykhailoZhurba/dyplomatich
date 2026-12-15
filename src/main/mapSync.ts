import { mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { gunzipSync, gzipSync } from 'node:zlib'
import type { MapDef } from '../core'
import { canonicalJson, isCustomMapId } from '../shared/customMap'
import { checkPlayable, parseMapBundleText, type MapBundle } from '../shared/mapCheck'
import type { MapView } from '../shared/maps'
import { parseMapPart } from '../shared/protocol'
import { customMapId } from './mapHash'

/** Передача власної карти від хоста гравцям: gzip, збирання шматків, перевірка й кеш на диску */

/** Скільки секунд гравець чекає на всі шматки карти */
export const MAP_TIMEOUT_MS = 30_000
/** Стиснута карта не більша за це (64 шматки по 32 КБ), розпакована теж обмежена */
export const MAX_GZ_BYTES = 2 * 1024 * 1024
export const MAX_RAW_BYTES = 5 * 1024 * 1024
export const MAP_CACHE_LIMIT = 20
export const CORRUPT_MAP = 'Хост надіслав пошкоджену карту'

/** Карта для передачі: gzip канонічного JSON { map, view }, той самий, з якого рахується id */
export function bundleFor(id: string, map: MapDef, view: MapView): { id: string; gz: Buffer } {
  return { id, gz: gzipSync(canonicalJson({ map, view })) }
}

/**
 * Збирає карту `id` із шматків у будь-якому порядку. Повертає пакет, коли всі шматки на місці;
 * кидає помилку, якщо дані пошкоджені (межі, розмір, хеш, перевірка карти). Шматки не тієї карти ігнорує.
 */
export class MapAssembler {
  private n = 0
  private parts = new Map<number, Buffer>()
  private size = 0

  constructor(readonly id: string) {}

  add(raw: unknown): MapBundle | null {
    const p = parseMapPart(raw)
    if (!p || p.id !== this.id) return null
    if (this.n && p.n !== this.n) throw new Error(CORRUPT_MAP)
    this.n = p.n
    if (!this.parts.has(p.i)) {
      const buf = Buffer.from(p.data, 'base64')
      this.size += buf.length
      if (this.size > MAX_GZ_BYTES) throw new Error(CORRUPT_MAP)
      this.parts.set(p.i, buf)
    }
    return this.parts.size === this.n ? decodeMap(this.id, Buffer.concat([...Array(this.n).keys()].map((i) => this.parts.get(i)!))) : null
  }
}

/** Розпаковує й перевіряє карту: розмір, форма й ліміти, `checkPlayable`, збіг SHA-256 з id. Кидає CORRUPT_MAP */
export function decodeMap(id: string, gz: Buffer): MapBundle {
  if (!isCustomMapId(id) || gz.length > MAX_GZ_BYTES) throw new Error(CORRUPT_MAP)
  try {
    const parsed = parseMapBundleText(gunzipSync(gz, { maxOutputLength: MAX_RAW_BYTES }).toString('utf8'))
    if (!parsed.ok) throw new Error(CORRUPT_MAP)
    const { map, view } = parsed.bundle
    if (customMapId({ map, view }) !== id || checkPlayable(map, view).length > 0) throw new Error(CORRUPT_MAP)
    return { map, view }
  } catch {
    throw new Error(CORRUPT_MAP)
  }
}

/** Кеш отриманих карт: `<dir>/<id>.json` = JSON { map, view }; до 20 найновіших */
export interface MapCache {
  get(id: string): MapBundle | null
  put(id: string, bundle: MapBundle): void
}

export function fileMapCache(dir: string, limit = MAP_CACHE_LIMIT): MapCache {
  // id перевіряється перед кожним зверненням до диска: з нього будується ім'я файлу
  const slot = (id: string): string | null => (isCustomMapId(id) ? join(dir, `${id}.json`) : null)
  return {
    get(id) {
      const path = slot(id)
      if (!path) return null
      try {
        const parsed = parseMapBundleText(readFileSync(path, 'utf8'))
        if (!parsed.ok) return null
        const { map, view } = parsed.bundle
        return customMapId({ map, view }) === id && checkPlayable(map, view).length === 0 ? { map, view } : null
      } catch {
        return null
      }
    },
    put(id, bundle) {
      const path = slot(id)
      if (!path) return
      try {
        mkdirSync(dir, { recursive: true })
        writeFileSync(`${path}.tmp`, canonicalJson({ map: bundle.map, view: bundle.view }), 'utf8')
        renameSync(`${path}.tmp`, path)
        const files = readdirSync(dir)
          .filter((f) => f.endsWith('.json') && isCustomMapId(f.slice(0, -5)))
          .map((f) => ({ f, at: statSync(join(dir, f)).mtimeMs }))
          .sort((a, b) => b.at - a.at)
        for (const { f } of files.slice(limit)) rmSync(join(dir, f), { force: true })
      } catch {
        // кеш лише прискорює: якщо диск недоступний, карту просто попросимо знову
      }
    }
  }
}
