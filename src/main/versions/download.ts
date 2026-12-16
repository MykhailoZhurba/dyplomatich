import { createHash } from 'node:crypto'
import { open, rename, rm } from 'node:fs/promises'
import type { AssetRef } from './releases'
import { MAX_ASSET_BYTES } from './releases'

/** Мінімум від `Response`, який нам потрібен: у production це `net.fetch`, у тестах підставка */
export interface HttpResponse {
  ok: boolean
  status: number
  body: ReadableStream<Uint8Array> | null
  text(): Promise<string>
}
export type FetchLike = (url: string, init: { signal: AbortSignal; headers?: Record<string, string> }) => Promise<HttpResponse>

export type DlResult = { ok: true } | { ok: false; error: string; cancelled?: boolean }

export const PROGRESS_INTERVAL_MS = 250
const CANCELLED = 'Завантаження скасовано'

const fail = (error: string, cancelled = false): DlResult => ({ ok: false, error, ...(cancelled ? { cancelled } : {}) })

export interface DownloadOpts {
  fetch: FetchLike
  asset: AssetRef
  /** Готовий файл з’являється тут лише після успішної перевірки SHA-256 */
  dest: string
  signal: AbortSignal
  onProgress?: (received: number, total: number) => void
  now?: () => number
}

/** Читає потік у файл `dest.part`, рахуючи SHA-256 і розмір по ходу; при будь-якій помилці нічого не лишає */
async function pump(res: HttpResponse, o: DownloadOpts, part: string): Promise<DlResult> {
  const body = res.body
  if (!body) return fail('Сервер не віддав файл')
  const now = o.now ?? Date.now
  const hash = createHash('sha256')
  const file = await open(part, 'w')
  const reader = body.getReader()
  let received = 0
  let lastEmit = 0
  // Скасування має зупиняти навіть читання, що зависло (потік не завжди сам реагує на сигнал)
  const aborted = new Promise<never>((_, reject) => o.signal.addEventListener('abort', () => reject(new Error(CANCELLED)), { once: true }))
  aborted.catch(() => undefined)
  try {
    for (;;) {
      if (o.signal.aborted) return fail(CANCELLED, true)
      const { done, value } = await Promise.race([reader.read(), aborted])
      if (done) break
      received += value.byteLength
      if (received > o.asset.size || received > MAX_ASSET_BYTES) return fail('Файл більший, ніж очікувалось: завантаження зупинено')
      hash.update(value)
      await file.write(value)
      const t = now()
      if (o.onProgress && t - lastEmit >= PROGRESS_INTERVAL_MS) {
        lastEmit = t
        o.onProgress(received, o.asset.size)
      }
    }
    if (received !== o.asset.size) return fail('Файл завантажився не повністю, спробуйте ще раз')
    if (hash.digest('hex') !== o.asset.sha256) return fail('Контрольна сума файлу не збігається: файл видалено, його не запущено')
    o.onProgress?.(received, o.asset.size)
    return { ok: true }
  } finally {
    await reader.cancel().catch(() => undefined)
    await file.close()
  }
}

/** Завантаження файлу релізу з перевіркою SHA-256, розміру й можливістю скасувати */
export async function downloadFile(o: DownloadOpts): Promise<DlResult> {
  const part = `${o.dest}.part`
  try {
    if (o.signal.aborted) return fail(CANCELLED, true)
    const res = await o.fetch(o.asset.url, { signal: o.signal, headers: { 'User-Agent': 'Diplomatych' } })
    if (!res.ok) return fail(`Сервер відповів помилкою ${res.status}`)
    const r = await pump(res, o, part)
    if (!r.ok) {
      await rm(part, { force: true })
      return r
    }
    await rename(part, o.dest)
    return r
  } catch (e) {
    await rm(part, { force: true }).catch(() => undefined)
    if (o.signal.aborted) return fail(CANCELLED, true)
    return fail(e instanceof Error && e.message ? `Не вдалося завантажити: ${e.message}` : 'Не вдалося завантажити файл')
  }
}
