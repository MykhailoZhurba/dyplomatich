import { describe, expect, it } from 'vitest'
import { edgeCost, snapPath } from './livewire'
import { blurred, noisy, paint, random, unevenLight } from './testPictures'
import type { Pixels, Pt } from './types'

const W = 600
const H = 240
const border = (x: number): number => 120 + 34 * Math.sin(x / 31) + 9 * Math.sin(x / 9)
/** Хвиляста темна межа двох кольорів; відстань рахуємо по вертикалі з поправкою на нахил */
function wavy(line = true): Pixels {
  return paint(W, H, (x, y) => {
    const slope = (border(x + 1) - border(x - 1)) / 2
    const d = Math.abs(y - border(x)) / Math.hypot(1, slope)
    if (line && d <= 1.2) return [30, 30, 30]
    return y < border(x) ? [236, 220, 170] : [150, 190, 225]
  })
}

const segDistance = (p: Pt, a: Pt, b: Pt): number => {
  const dx = b[0] - a[0]
  const dy = b[1] - a[1]
  const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy || 1)))
  return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy)
}

/** Частка справжньої межі, до якої прокладена лінія підійшла ближче 3 px */
function coverage(px: Pixels): number {
  const cost = edgeCost(px)
  const rnd = random(11)
  const jitter = (x: number): Pt => [x + Math.round(rnd() * 8 - 4), Math.round(border(x) + rnd() * 8 - 4)]
  let near = 0
  let all = 0
  for (let x0 = 10; x0 + 60 < W - 10; x0 += 60) {
    // клік через 80 px уздовж самої межі (вона довша за свою проєкцію на вісь x)
    let x1 = x0
    for (let len = 0; len < 80 && x1 < W - 6; x1++) len += Math.hypot(1, border(x1 + 1) - border(x1))
    const from = jitter(x0)
    const to = jitter(x1)
    const path = snapPath(cost, W, H, from, to)
    for (let x = x0 + 4; x <= x1 - 4; x++) {
      const p: Pt = [x, border(x)]
      all++
      if (path.some((a, i) => i > 0 && segDistance(p, path[i - 1]!, a) <= 3)) near++
    }
  }
  return near / all
}

describe('розумний олівець', () => {
  it('іде темною лінією на чистій картинці', () => {
    expect(coverage(wavy())).toBeGreaterThanOrEqual(0.9)
  })
  it('тримається межі двох кольорів без лінії', () => {
    expect(coverage(wavy(false))).toBeGreaterThanOrEqual(0.9)
  })
  it('тримається межі на розмитому фото з шумом і нерівним світлом', () => {
    expect(coverage(noisy(unevenLight(blurred(wavy(), 2)), 18))).toBeGreaterThanOrEqual(0.75)
  })
  it('бачить світлу лінію на темному тлі', () => {
    const px = paint(60, 40, (_x, y) => (Math.abs(y - 20) <= 1 ? [220, 220, 220] : [30, 40, 60]))
    const cost = edgeCost(px)
    expect(cost[20 * 60 + 30]!).toBeLessThan(0.3)
    expect(cost[8 * 60 + 30]!).toBeGreaterThan(0.8)
  })
  it('зберігає кінці точно і спрощує рівну лінію', () => {
    const cost = new Float32Array(100 * 100).fill(1)
    expect(snapPath(cost, 100, 100, [10.4, 20.2], [60.7, 20.2])).toEqual([[10.4, 20.2], [60.7, 20.2]])
  })
  it('повертає пряму для однакових точок і вздовж краю полотна', () => {
    const cost = edgeCost(wavy())
    expect(snapPath(cost, W, H, [5, 5], [5, 5])).toEqual([[5, 5], [5, 5]])
    expect(snapPath(cost, W, H, [0, 5], [0, 200])).toEqual([[0, 5], [0, 200]])
  })
  it('притискає точки поза полотном до нього і не змінює вхідні', () => {
    const from: Pt = [-30, 50]
    const to: Pt = [90, 900]
    const path = snapPath(new Float32Array(100 * 100).fill(1), 100, 100, from, to)
    expect(path[0]).toEqual([0, 50])
    expect(path.at(-1)).toEqual([90, 99])
    expect(from).toEqual([-30, 50])
    expect(to).toEqual([90, 900])
  })
})
