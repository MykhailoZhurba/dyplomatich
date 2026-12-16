import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { CACHE_TTL_MS, RETRY_AFTER_FAIL_MS, createReleasesSource, isFresh } from './cache'
import type { FetchLike } from './download'
import { rawRelease } from './fixtures'

let dir = ''
let file = ''
beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'cache-test-'))
  file = join(dir, 'versions-cache.json')
})
afterEach(() => rm(dir, { recursive: true, force: true }))

function server(body: unknown = [rawRelease('0.5.0'), rawRelease('0.4.0')]) {
  const s = { calls: 0, urls: [] as string[], headers: [] as Array<Record<string, string> | undefined>, fail: false, status: 200, body }
  const fetch: FetchLike = async (url, init) => {
    s.calls++
    s.urls.push(url)
    s.headers.push(init.headers)
    if (s.fail) throw new Error('offline')
    return { ok: s.status === 200, status: s.status, body: null, text: async () => JSON.stringify(s.body) }
  }
  return { s, fetch }
}

describe('кеш списку релізів', () => {
  it('isFresh: свіжий лише в межах 10 хвилин', () => {
    expect(isFresh(1000, 1000 + CACHE_TTL_MS - 1)).toBe(true)
    expect(isFresh(1000, 1000 + CACHE_TTL_MS)).toBe(false)
    expect(isFresh(5000, 1000)).toBe(false)
  })

  it('питає GitHub раз, далі до 10 хвилин віддає кеш, force оминає його', async () => {
    const { s, fetch } = server()
    let t = 1_000_000
    const get = createReleasesSource({ fetch, platform: 'win32', file, now: () => t })
    const a = await get()
    expect(a).toMatchObject({ ok: true, offline: false, checkedAt: t })
    expect(a.ok && a.releases.map((r) => r.version)).toEqual(['0.5.0', '0.4.0'])
    t += CACHE_TTL_MS - 1000
    await get()
    expect(s.calls).toBe(1)
    await get(true)
    expect(s.calls).toBe(2)
    t += CACHE_TTL_MS + 1
    await get()
    expect(s.calls).toBe(3)
    expect(s.urls[0]).toBe('https://api.github.com/repos/MykhailoZhurba/dyplomatich/releases?per_page=100')
    expect(s.headers[0]).toEqual({ Accept: 'application/vnd.github+json', 'User-Agent': 'Diplomatych' })
  })

  it('одночасні виклики роблять один запит', async () => {
    const { s, fetch } = server()
    const get = createReleasesSource({ fetch, platform: 'win32', file })
    await Promise.all([get(), get(), get(true)])
    expect(s.calls).toBe(1)
  })

  it('пише кеш на диск, і новий запуск читає його без запиту', async () => {
    const a = server()
    let t = 5_000_000
    await createReleasesSource({ fetch: a.fetch, platform: 'win32', file, now: () => t })()
    const b = server()
    t += 60_000
    const r = await createReleasesSource({ fetch: b.fetch, platform: 'win32', file, now: () => t })()
    expect(b.s.calls).toBe(0)
    expect(r).toMatchObject({ ok: true, offline: false })
  })

  it('без інтернету показує збережений список з позначкою offline і не б’є сервер щосекунди', async () => {
    const a = server()
    let t = 1_000_000
    await createReleasesSource({ fetch: a.fetch, platform: 'win32', file, now: () => t })()
    const b = server()
    b.s.fail = true
    t += CACHE_TTL_MS + 1
    const get = createReleasesSource({ fetch: b.fetch, platform: 'win32', file, now: () => t })
    const r1 = await get()
    expect(r1).toMatchObject({ ok: true, offline: true })
    expect(r1.ok && r1.releases).toHaveLength(2)
    t += RETRY_AFTER_FAIL_MS - 1
    expect(await get()).toMatchObject({ ok: true, offline: true })
    expect(b.s.calls).toBe(1)
    t += 2
    await get()
    expect(b.s.calls).toBe(2)
    await get(true)
    expect(b.s.calls).toBe(3)
  })

  it('без інтернету й без кешу повертає помилку; HTTP-помилка теж не псує кеш', async () => {
    const a = server()
    a.s.fail = true
    const r = await createReleasesSource({ fetch: a.fetch, platform: 'win32', file })()
    expect(r.ok).toBe(false)
    const b = server()
    b.s.status = 403
    const r2 = await createReleasesSource({ fetch: b.fetch, platform: 'win32', file })()
    expect(!r2.ok && r2.error).toContain('403')
  })

  it('відповідь не масивом відхиляється, зіпсований файл кешу ігнорується', async () => {
    await writeFile(file, '{oops')
    const a = server({ message: 'rate limited' })
    const r = await createReleasesSource({ fetch: a.fetch, platform: 'win32', file })()
    expect(r.ok).toBe(false)
    expect(await readFile(file, 'utf8')).toBe('{oops')
  })
})
