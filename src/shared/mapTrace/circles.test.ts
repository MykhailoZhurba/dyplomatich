import { describe, expect, it } from 'vitest'
import { findCircles } from './circles'
import { brightness, smoothChannels } from './imageOps'
import { noisy, paint, type Rgb } from './testPictures'
import type { Pixels } from './types'

const LAND: Rgb = [220, 200, 150]
const INK: Rgb = [15, 15, 15]
const find = (px: Pixels) => findCircles(brightness(smoothChannels(px)), px.width)

/** Карта з лініями й фішкою радіуса r у точці (90, 80); усередині темна фігурка, `over` малює щось зверху */
const token = (r: number, fill: Rgb, over: (x: number, y: number) => Rgb | null = () => null): Pixels =>
  paint(240, 180, (x, y) => {
    const d = Math.hypot(x - 90, y - 80)
    const top = over(x, y)
    if (top) return top
    if (d <= r - 2) return Math.abs(x - 90) < r / 5 && Math.abs(y - 80) < r / 2 ? [60, 70, 50] : fill
    if (d <= r) return INK
    return Math.abs(x - 170) <= 1 || Math.abs(y - 80) <= 1 ? INK : LAND
  })

describe('пошук кіл', () => {
  it.each([[40, [200, 40, 40]], [24, [40, 40, 200]], [40, LAND]] as [number, Rgb][])('знаходить фішку радіуса %i', (r, fill) => {
    const circles = find(noisy(token(r, fill), 6))
    expect(circles.length).toBeGreaterThan(0)
    for (const c of circles) {
      expect(Math.abs(c.x - 90), 'центр по x').toBeLessThanOrEqual(4)
      expect(Math.abs(c.y - 80), 'центр по y').toBeLessThanOrEqual(4)
      expect(Math.abs(c.r - r), 'радіус').toBeLessThanOrEqual(5)
    }
  })
  it('бачить фішку й під стрілкою', () => {
    const arrow = token(40, [40, 40, 200], (x, y) => (x >= 90 && Math.abs(y - 80 - (x - 90) / 2) <= 5 ? [230, 20, 20] : null))
    expect(find(arrow).some((c) => Math.hypot(c.x - 90, c.y - 80) <= 3 && Math.abs(c.r - 40) <= 5)).toBe(true)
  })
  it('не бачить кіл серед ліній, квадратів і плям шуму', () => {
    const grid = paint(300, 200, (x, y) => (x % 60 <= 2 || y % 50 <= 2 || (x % 60 > 20 && x % 60 < 40 && y % 50 > 15 && y % 50 < 35) ? INK : LAND))
    expect(find(noisy(grid, 10))).toEqual([])
  })
})
