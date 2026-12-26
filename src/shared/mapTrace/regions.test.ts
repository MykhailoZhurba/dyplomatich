import { describe, expect, it } from 'vitest'
import { joinRegions, regionAt, regionsOf } from './regions'
import { MIN_REGION_AREA } from './types'

/** Картинка з рядків: '#' це межа */
function mask(rows: string[]): { wall: Uint8Array; width: number; height: number } {
  return { width: rows[0]!.length, height: rows.length, wall: Uint8Array.from(rows.join(''), (c) => (c === '#' ? 1 : 0)) }
}
const of = (rows: string[], minArea = 1) => {
  const m = mask(rows)
  return regionsOf(m.wall, m.width, m.height, { minArea })
}
const bars = (xs: number[], width = 100, height = 20): Uint8Array =>
  Uint8Array.from({ length: width * height }, (_, i) => (xs.includes(i % width) ? 1 : 0))

describe('ділянки', () => {
  it('нумерує за першим пікселем і не лишає порожніх', () => {
    const r = of(['..#..', '..#..', '#####', '.....'])
    expect(r.count).toBe(3)
    expect([...r.labels].every((l) => l >= 0 && l < 3)).toBe(true)
    expect(regionAt(r, [0, 0])).toBe(0)
    expect(regionAt(r, [4, 0])).toBe(1)
    expect(regionAt(r, [0, 3])).toBe(2)
  })
  it('ділить товсту межу посередині', () => {
    const r = regionsOf(bars([47, 48, 49, 50, 51, 52]), 100, 20)
    expect(regionAt(r, [49, 10])).toBe(0)
    expect(regionAt(r, [50, 10])).toBe(1)
  })
  it('поглинає дрібні клаптики', () => {
    const r = regionsOf(bars([3]), 100, 20, { minArea: MIN_REGION_AREA + 1 })
    expect(r.count).toBe(1)
    expect(regionsOf(bars([3]), 100, 20).count).toBe(2)
  })
  it('з самих меж виходить одна ділянка', () => {
    const r = of(['###', '###'])
    expect(r.count).toBe(1)
    expect([...r.labels]).toEqual([0, 0, 0, 0, 0, 0])
  })
  it('бере найближчу ділянку для точки поза полотном', () => {
    const r = regionsOf(bars([50]), 100, 20)
    expect(regionAt(r, [-5, -5])).toBe(0)
    expect(regionAt(r, [500, 500])).toBe(1)
  })
  it('обʼєднує пари й перенумеровує, не змінюючи вхідні', () => {
    const r = regionsOf(bars([25, 50, 75]), 100, 20)
    const joined = joinRegions(r, [[[90, 5], [10, 5]], [[10, 5], [60, 5]]])
    expect(r.count).toBe(4)
    expect(joined.count).toBe(2)
    expect(regionAt(joined, [90, 5])).toBe(0)
    expect(regionAt(joined, [60, 5])).toBe(0)
    expect(regionAt(joined, [30, 5])).toBe(1)
    expect(regionAt(r, [90, 5])).toBe(3)
  })
  it('рахує велике полотно швидко', () => {
    const wall = Uint8Array.from({ length: 1700 * 1300 }, (_, i) => (i % 1700 % 100 < 3 || Math.floor(i / 1700) % 100 < 3 ? 1 : 0))
    const start = performance.now()
    expect(regionsOf(wall, 1700, 1300).count).toBe(17 * 13)
    expect(performance.now() - start).toBeLessThan(1500)
  })
})
