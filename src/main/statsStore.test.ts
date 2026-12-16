import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { MAX_HOST_RECORDS, STATS_MAX_BYTES, type GameRecord } from '../shared/stats'
import { fileStatsStore, memoryStatsStore } from './statsStore'

const dirs: string[] = []
const tmp = (): string => {
  const d = mkdtempSync(join(tmpdir(), 'dyp-stats-'))
  dirs.push(d)
  return d
}
afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true })
})

const rec = (id: string, extra: Partial<GameRecord> = {}): GameRecord => ({
  id, endedAt: 1, mapId: 'europe', turns: 10, mode: 'net', drawn: false, winners: ['A'],
  powers: [{ power: 'A', holder: { kind: 'human', name: 'Аліса' }, scEnd: 9, scMax: 9, betrayals: 0, bestGain: 2 }], ...extra
})

describe('сховище статистики на диску', () => {
  it('порожньо, доки нічого не записано; запис переживає нове відкриття', () => {
    const dir = tmp()
    expect(fileStatsStore(dir).list()).toEqual([])
    fileStatsStore(dir).add(rec('a'))
    expect(fileStatsStore(dir).list()).toEqual([rec('a')])
  })

  it('та сама партія не дублюється', () => {
    const s = fileStatsStore(tmp())
    s.add(rec('a'))
    s.add(rec('a', { endedAt: 99 }))
    expect(s.list()).toHaveLength(1)
    expect(s.list()[0]!.endedAt).toBe(1)
  })

  it('не більше 500 записів: лишаються найновіші', () => {
    const s = fileStatsStore(tmp())
    for (let i = 0; i < MAX_HOST_RECORDS + 5; i++) s.add(rec(`g${i}`))
    const ids = s.list().map((r) => r.id)
    expect(ids).toHaveLength(MAX_HOST_RECORDS)
    expect(ids[0]).toBe('g5')
  })

  it('зіпсований файл іде в .bak, статистика починається наново', () => {
    const dir = tmp()
    writeFileSync(join(dir, 'stats.json'), '{ не json')
    const s = fileStatsStore(dir)
    expect(s.list()).toEqual([])
    expect(readFileSync(join(dir, 'stats.json.bak'), 'utf8')).toBe('{ не json')
    expect(existsSync(join(dir, 'stats.json'))).toBe(false)
    s.add(rec('a'))
    expect(s.list()).toHaveLength(1)
  })

  it('файл не тієї форми теж вважається зіпсованим', () => {
    const dir = tmp()
    writeFileSync(join(dir, 'stats.json'), JSON.stringify({ v: 7, records: [] }))
    expect(fileStatsStore(dir).list()).toEqual([])
    expect(existsSync(join(dir, 'stats.json.bak'))).toBe(true)
  })

  it('завеликий файл не читається', () => {
    const dir = tmp()
    writeFileSync(join(dir, 'stats.json'), ' '.repeat(STATS_MAX_BYTES + 1))
    expect(fileStatsStore(dir).list()).toEqual([])
    expect(existsSync(join(dir, 'stats.json.bak'))).toBe(true)
  })

  it('недійсні записи у справжньому файлі пропускаються', () => {
    const dir = tmp()
    writeFileSync(join(dir, 'stats.json'), JSON.stringify({ v: 1, records: [rec('a'), { id: 5 }, 'x'] }))
    expect(fileStatsStore(dir).list()).toEqual([rec('a')])
  })

  it('очищення', () => {
    const s = fileStatsStore(tmp())
    s.add(rec('a'))
    s.clear()
    expect(s.list()).toEqual([])
  })

  it('записи з великою кількістю довгих імен не роздувають файл понад ліміт', () => {
    const dir = tmp()
    const s = fileStatsStore(dir)
    const powers = Array.from({ length: 24 }, (_, i) => ({ power: `P${i}`, name: 'н'.repeat(128), nameEn: 'n'.repeat(128), holder: { kind: 'human' as const, name: 'ж'.repeat(64) }, scEnd: 1, scMax: 1, betrayals: 0, bestGain: 0 }))
    writeFileSync(join(dir, 'stats.json'), JSON.stringify({ v: 1, records: Array.from({ length: 100 }, (_, i) => rec(`old${i}`, { powers })) }))
    for (let i = 0; i < 5; i++) s.add(rec(`g${i}`, { powers }))
    expect(readFileSync(join(dir, 'stats.json')).length).toBeLessThanOrEqual(STATS_MAX_BYTES)
    expect(s.list().length).toBeGreaterThan(0)
  })
})

describe('сховище в пам’яті', () => {
  it('додає й очищає', () => {
    const s = memoryStatsStore()
    s.add(rec('a'))
    expect(s.list()).toHaveLength(1)
    s.clear()
    expect(s.list()).toEqual([])
  })
})
