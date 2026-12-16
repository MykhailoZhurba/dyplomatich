import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { downloadFile, type FetchLike, type HttpResponse } from './download'
import { sha256 } from './fixtures'
import type { AssetRef } from './releases'

const enc = new TextEncoder()
let dir = ''
beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'dl-test-'))
})
afterEach(() => rm(dir, { recursive: true, force: true }))

/** Потік з кількох шматків; `gate` дозволяє зупинитись між шматками (для скасування) */
function streamOf(chunks: Uint8Array[], between?: (i: number) => void): ReadableStream<Uint8Array> {
  let i = 0
  return new ReadableStream({
    pull(c) {
      if (i >= chunks.length) return c.close()
      between?.(i)
      c.enqueue(chunks[i++] as Uint8Array)
    }
  })
}
const respond = (body: ReadableStream<Uint8Array> | null, ok = true, status = 200): FetchLike => async () => ({ ok, status, body, text: async () => '' }) as HttpResponse
const assetFor = (data: Uint8Array, over: Partial<AssetRef> = {}): AssetRef => ({ name: 'f.bin', url: 'https://x/f.bin', size: data.length, sha256: sha256(data), ...over })
const files = () => readdir(dir)

describe('завантаження файлу з перевіркою SHA-256', () => {
  const data = enc.encode('hello diplomatych'.repeat(100))
  const parts = [data.slice(0, 500), data.slice(500, 1200), data.slice(1200)]

  it('зберігає файл і віддає прогрес, коли сума й розмір збігаються', async () => {
    const dest = join(dir, 'f.bin')
    const seen: number[][] = []
    let t = 0
    const r = await downloadFile({ fetch: respond(streamOf(parts)), asset: assetFor(data), dest, signal: new AbortController().signal, onProgress: (a, b) => seen.push([a, b]), now: () => (t += 300) })
    expect(r).toEqual({ ok: true })
    expect(Buffer.from(await readFile(dest)).equals(Buffer.from(data))).toBe(true)
    expect(await files()).toEqual(['f.bin'])
    expect(seen.at(-1)).toEqual([data.length, data.length])
  })

  it('прогрес не частіше ~4 разів на секунду', async () => {
    const seen: number[] = []
    await downloadFile({ fetch: respond(streamOf(parts)), asset: assetFor(data), dest: join(dir, 'f.bin'), signal: new AbortController().signal, onProgress: (a) => seen.push(a), now: () => 1000 })
    // однаковий годинник: один кадр під час читання (перший) і підсумковий
    expect(seen).toHaveLength(2)
  })

  it('при хибній сумі видаляє все й повертає українську помилку', async () => {
    const r = await downloadFile({ fetch: respond(streamOf(parts)), asset: assetFor(data, { sha256: 'b'.repeat(64) }), dest: join(dir, 'f.bin'), signal: new AbortController().signal })
    expect(r.ok).toBe(false)
    expect(!r.ok && r.error).toContain('Контрольна сума')
    expect(await files()).toEqual([])
  })

  it('зупиняється, коли сервер віддає більше, ніж заявлено', async () => {
    const r = await downloadFile({ fetch: respond(streamOf(parts)), asset: assetFor(data, { size: 600 }), dest: join(dir, 'f.bin'), signal: new AbortController().signal })
    expect(!r.ok && r.error).toContain('більший')
    expect(await files()).toEqual([])
  })

  it('відхиляє файл, що коротший за заявлений розмір', async () => {
    const r = await downloadFile({ fetch: respond(streamOf(parts)), asset: assetFor(data, { size: data.length + 10 }), dest: join(dir, 'f.bin'), signal: new AbortController().signal })
    expect(!r.ok && r.error).toContain('не повністю')
    expect(await files()).toEqual([])
  })

  it('скасування посеред завантаження прибирає тимчасовий файл', async () => {
    const ctl = new AbortController()
    const r = await downloadFile({ fetch: respond(streamOf(parts, (i) => i === 1 && ctl.abort())), asset: assetFor(data), dest: join(dir, 'f.bin'), signal: ctl.signal })
    expect(r).toMatchObject({ ok: false, cancelled: true })
    expect(await files()).toEqual([])
  })

  it('скасування зупиняє й читання, що зависло', async () => {
    const ctl = new AbortController()
    const hang = new ReadableStream<Uint8Array>({ start: (c) => c.enqueue(parts[0] as Uint8Array) })
    setTimeout(() => ctl.abort(), 20)
    const r = await downloadFile({ fetch: respond(hang), asset: assetFor(data), dest: join(dir, 'f.bin'), signal: ctl.signal })
    expect(r).toMatchObject({ ok: false, cancelled: true })
    expect(await files()).toEqual([])
  })

  it('уже скасований сигнал не робить запиту', async () => {
    const ctl = new AbortController()
    ctl.abort()
    let called = false
    const r = await downloadFile({ fetch: async () => ((called = true), { ok: true, status: 200, body: null, text: async () => '' }), asset: assetFor(data), dest: join(dir, 'f.bin'), signal: ctl.signal })
    expect(called).toBe(false)
    expect(r).toMatchObject({ ok: false, cancelled: true })
  })

  it('помилка HTTP, відсутнє тіло й збій мережі дають помилку без файлів', async () => {
    const sig = new AbortController().signal
    const a = assetFor(data)
    expect(await downloadFile({ fetch: respond(null, false, 404), asset: a, dest: join(dir, 'f.bin'), signal: sig })).toMatchObject({ ok: false })
    expect(await downloadFile({ fetch: respond(null), asset: a, dest: join(dir, 'f.bin'), signal: sig })).toMatchObject({ ok: false })
    const boom: FetchLike = async () => {
      throw new Error('net::ERR_FAILED')
    }
    const r = await downloadFile({ fetch: boom, asset: a, dest: join(dir, 'f.bin'), signal: sig })
    expect(!r.ok && r.error).toContain('net::ERR_FAILED')
    expect(await files()).toEqual([])
  })
})
