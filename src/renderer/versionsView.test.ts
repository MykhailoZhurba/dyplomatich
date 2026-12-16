import { describe, expect, it } from 'vitest'
import type { VersionInfo } from '../shared/versions'
import { formatDate, markDownloaded, pendingUpdate, percent, sizeMb, visibleVersions, without } from './versionsView'

const v = (version: string, extra: Partial<VersionInfo> = {}): VersionInfo => ({
  version, date: '2026-12-01T10:00:00Z', prerelease: false, notes: '', url: '', current: false, downloaded: false, available: true, ...extra,
})

describe('pendingUpdate', () => {
  const list = [v('0.4.0', { current: true }), v('0.5.0'), v('0.5.1', { prerelease: true }), v('0.3.0')]
  it('повертає найновішу стабільну, тестові ігнорує', () => {
    expect(pendingUpdate(list, '0.4.0', null)?.version).toBe('0.5.0')
  })
  it('нічого, коли поточна вже найновіша', () => {
    expect(pendingUpdate(list, '0.5.0', null)).toBeUndefined()
  })
  it('відкладена версія не показується, а новіша за неї показується', () => {
    expect(pendingUpdate(list, '0.4.0', '0.5.0')).toBeUndefined()
    expect(pendingUpdate([...list, v('0.6.0')], '0.4.0', '0.5.0')?.version).toBe('0.6.0')
  })
  it('зіпсований запис про відкладену версію ігнорується', () => {
    expect(pendingUpdate(list, '0.4.0', 'abc')?.version).toBe('0.5.0')
  })
  it('версія без файлу для цієї ОС не пропонується', () => {
    expect(pendingUpdate([v('0.5.0', { available: false })], '0.4.0', null)).toBeUndefined()
  })
  it('порівнює числа, а не рядки', () => {
    expect(pendingUpdate([v('0.10.0'), v('0.9.0')], '0.2.0', null)?.version).toBe('0.10.0')
  })
})

describe('visibleVersions', () => {
  const list = [v('0.3.0'), v('0.5.1', { prerelease: true }), v('0.5.0'), v('0.4.5', { prerelease: true, downloaded: true })]
  it('новіші першими, тестові приховані', () => {
    expect(visibleVersions(list, false).map((x) => x.version)).toEqual(['0.5.0', '0.4.5', '0.3.0'])
  })
  it('з прапорцем показує й тестові', () => {
    expect(visibleVersions(list, true).map((x) => x.version)).toEqual(['0.5.1', '0.5.0', '0.4.5', '0.3.0'])
  })
  it('не змінює вхідний масив', () => {
    const copy = [...list]
    visibleVersions(list, true)
    expect(list).toEqual(copy)
  })
})

describe('допоміжні', () => {
  it('sizeMb не дає нуля', () => {
    expect(sizeMb(10)).toBe(1)
    expect(sizeMb(110 * 1024 * 1024)).toBe(110)
  })
  it('percent обмежений 0–100', () => {
    expect(percent(undefined)).toBe(0)
    expect(percent({ version: '1.0.0', received: 50, total: 200 })).toBe(25)
    expect(percent({ version: '1.0.0', received: 500, total: 200 })).toBe(100)
    expect(percent({ version: '1.0.0', received: 5, total: 0 })).toBe(0)
  })
  it('formatDate: рік є, зіпсована дата порожня', () => {
    expect(formatDate('2026-12-01T10:00:00Z', 'en')).toContain('2026')
    expect(formatDate('not a date', 'uk')).toBe('')
  })
  it('without прибирає ключ і не міняє вхід', () => {
    const rec = { a: 1, b: 2 }
    expect(without(rec, 'a')).toEqual({ b: 2 })
    expect(rec).toEqual({ a: 1, b: 2 })
  })
  it('markDownloaded міняє лише одну версію', () => {
    const out = markDownloaded([v('0.1.0'), v('0.2.0')], '0.2.0', true)
    expect(out.map((x) => x.downloaded)).toEqual([false, true])
  })
})
