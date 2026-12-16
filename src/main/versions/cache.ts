import { readFile, writeFile } from 'node:fs/promises'
import type { FetchLike } from './download'
import { RELEASES_URL, parseReleases, type Platform, type Release } from './releases'

/** GitHub без ключа дає 60 запитів на годину з адреси, тож не частіше раза на 10 хвилин */
export const CACHE_TTL_MS = 10 * 60 * 1000
/** Після невдалого запиту без `force` повторюємо не раніше ніж через хвилину */
export const RETRY_AFTER_FAIL_MS = 60 * 1000
export const FETCH_TIMEOUT_MS = 15 * 1000
const MAX_JSON_CHARS = 2 * 1024 * 1024

export interface ReleasesResult {
  releases: Release[]
  checkedAt: number
  /** Показано збережений список, бо GitHub недоступний */
  offline: boolean
}
export type ReleasesOutcome = ({ ok: true } & ReleasesResult) | { ok: false; error: string }

export interface SourceDeps {
  fetch: FetchLike
  platform: Platform
  /** Файл кешу (`userData/versions-cache.json`) */
  file: string
  now?: () => number
}

interface Cached {
  raw: unknown
  checkedAt: number
}

/** Кеш придатний, поки не минуло `ttl` */
export const isFresh = (checkedAt: number, now: number, ttl = CACHE_TTL_MS): boolean => now - checkedAt >= 0 && now - checkedAt < ttl

async function readCache(file: string): Promise<Cached | null> {
  try {
    const j: unknown = JSON.parse(await readFile(file, 'utf8'))
    if (typeof j !== 'object' || j === null) return null
    const { v, checkedAt, data } = j as Record<string, unknown>
    if (v !== 1 || typeof checkedAt !== 'number' || !Number.isFinite(checkedAt) || !Array.isArray(data)) return null
    return { raw: data, checkedAt }
  } catch {
    return null
  }
}

async function fetchRaw(f: FetchLike, timeoutMs: number): Promise<unknown> {
  const res = await f(RELEASES_URL, {
    signal: AbortSignal.timeout(timeoutMs),
    headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'Diplomatych' }
  })
  if (!res.ok) throw new Error(`GitHub відповів ${res.status}`)
  const text = await res.text()
  if (text.length > MAX_JSON_CHARS) throw new Error('Відповідь GitHub завелика')
  return JSON.parse(text)
}

/** Список релізів із кешем у пам’яті й на диску: без інтернету показується останній збережений */
export function createReleasesSource(d: SourceDeps): (force?: boolean) => Promise<ReleasesOutcome> {
  const now = d.now ?? Date.now
  let mem: Cached | null | undefined
  let failedAt = -Infinity
  let inflight: Promise<ReleasesOutcome> | null = null

  const result = (c: Cached, offline: boolean): ReleasesOutcome => ({ ok: true, releases: parseReleases(c.raw, d.platform), checkedAt: c.checkedAt, offline })

  async function refresh(): Promise<ReleasesOutcome> {
    try {
      const raw = await fetchRaw(d.fetch, FETCH_TIMEOUT_MS)
      if (!Array.isArray(raw)) throw new Error('Несподівана відповідь GitHub')
      mem = { raw, checkedAt: now() }
      failedAt = -Infinity
      const text = JSON.stringify({ v: 1, checkedAt: mem.checkedAt, data: raw })
      if (text.length <= MAX_JSON_CHARS) await writeFile(d.file, text, 'utf8').catch(() => undefined)
      return result(mem, false)
    } catch (e) {
      failedAt = now()
      if (mem) return result(mem, true)
      return { ok: false, error: `Не вдалося отримати список версій${e instanceof Error && e.message ? `: ${e.message}` : ''}` }
    }
  }

  return async (force = false) => {
    if (mem === undefined) mem = await readCache(d.file)
    if (inflight) return inflight
    const t = now()
    if (!force && mem && isFresh(mem.checkedAt, t)) return result(mem, false)
    if (!force && mem && isFresh(failedAt, t, RETRY_AFTER_FAIL_MS)) return result(mem, true)
    inflight = refresh().finally(() => {
      inflight = null
    })
    return inflight
  }
}
