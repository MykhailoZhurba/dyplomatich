import { describe, expect, it } from 'vitest'
import { detectWalls, wallThreshold } from './detect'
import { morph, MORPH_RADIUS } from './imageOps'
import { regionAt, regionsOf } from './regions'
import { blurred, noisy, paint, random, unevenLight, type Rgb } from './testPictures'
import type { Pixels, Pt } from './types'

const W = 300
const H = 200
const CENTERS: Pt[] = [[75, 50], [225, 50], [75, 150], [225, 150]]
const BEIGE: Rgb = [236, 220, 170]

/** Чотири плоскі ділянки, розділені лініями заданої яскравості */
function cross(line: Rgb, half = 1): Pixels {
  return paint(W, H, (x, y) => (Math.abs(x - 150) <= half || Math.abs(y - 100) <= half ? line : BEIGE))
}

function split(px: Pixels, sensitivity = 0.5): number {
  const regions = regionsOf(detectWalls(px, sensitivity), px.width, px.height)
  expect(new Set(CENTERS.map((c) => regionAt(regions, c))).size).toBe(4)
  return regions.count
}

describe('автоматичні межі', () => {
  it('поріг спадає від чутливості', () => {
    expect(wallThreshold(0)).toBeCloseTo(40)
    expect(wallThreshold(0.5)).toBeCloseTo(18)
    expect(wallThreshold(1)).toBeCloseTo(5)
  })
  it('морфологія дорівнює квадрату з радіусом, і біля країв теж', () => {
    const w = 23
    const h = 17
    const rnd = random(5)
    const src = Float32Array.from({ length: w * h }, () => Math.floor(rnd() * 1000))
    const naive = Array.from({ length: w * h }, (_, i) => {
      const near = [...src].filter((_v, j) => Math.abs((j % w) - (i % w)) <= MORPH_RADIUS && Math.abs(Math.floor(j / w) - Math.floor(i / w)) <= MORPH_RADIUS)
      return Math.max(...near)
    })
    expect([...morph(src, w, true)]).toEqual(naive)
  })
  it('знаходить темні лінії на плоских кольорах', () => {
    expect(split(cross([20, 20, 20]))).toBe(4)
  })
  it('витримує шум, як у JPEG', () => {
    expect(split(noisy(cross([20, 20, 20]), 14))).toBe(4)
  })
  it('витримує розмиття і нерівне освітлення', () => {
    expect(split(noisy(unevenLight(blurred(cross([20, 20, 20]), 2)), 8))).toBe(4)
  })
  it('знаходить тонку бліду лінію', () => {
    expect(split(cross([196, 184, 140], 0))).toBe(4)
  })
  it('розділяє два кольори без лінії між ними', () => {
    const colors: Rgb[] = [BEIGE, [150, 190, 225], [210, 140, 140], [160, 200, 150]]
    const px = paint(W, H, (x, y) => colors[(x < 150 ? 0 : 1) + (y < 100 ? 0 : 2)]!)
    expect(split(px)).toBe(4)
  })
  it('знаходить світлі лінії на темному тлі', () => {
    const px = paint(W, H, (x, y) => (Math.abs(x - 150) <= 1 || Math.abs(y - 100) <= 1 ? [210, 210, 210] : [25, 30, 45]))
    expect(split(px)).toBe(4)
  })
  it('прибирає дрібні плями, але не короткі відрізки довгих ліній', () => {
    const px = paint(W, H, (x, y) => (Math.abs(x - 150) <= 1 || (x >= 40 && x < 48 && y >= 40 && y < 48) ? [20, 20, 20] : BEIGE))
    const walls = detectWalls(px, 0.5)
    expect(walls[44 * W + 40]).toBe(0)
    expect(walls[44 * W + 150]).toBe(1)
  })
  it('не змінює картинку', () => {
    const px = cross([20, 20, 20])
    const before = Uint8ClampedArray.from(px.data)
    detectWalls(px, 1)
    expect(px.data).toEqual(before)
  })
})
