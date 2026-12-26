import { describe, expect, it } from 'vitest'
import { regionColors, sameColor } from './regionColors'
import type { Pixels, Regions } from './types'

/** Чотири ділянки 10x10 у ряд: дві сині (одна з великим червоним значком), зелена й блакитна */
const W = 40
const H = 10
const regions: Regions = { width: W, height: H, count: 4, labels: Int32Array.from({ length: W * H }, (_, i) => Math.floor((i % W) / 10)) }
const FILL = [[40, 90, 200], [44, 94, 196], [60, 160, 70], [120, 180, 230]] as const
function picture(): Pixels {
  const data = new Uint8ClampedArray(W * H * 4)
  for (let i = 0; i < W * H; i++) {
    const x = i % W
    const badge = x >= 11 && x < 17 && i / W >= 2 && i / W < 8
    const rgb = badge ? [210, 30, 30] : FILL[regions.labels[i]!]!
    data.set([...rgb, 255], 4 * i)
  }
  return { width: W, height: H, data }
}

describe('колір ділянок', () => {
  const colors = regionColors(regions, new Uint8Array(W * H), picture())

  it('значок не зсуває переважного кольору', () => {
    expect([...colors.slice(3, 6)]).toEqual([44, 94, 196])
  })

  it('знаходить усі ділянки того ж кольору й лише їх', () => {
    expect(sameColor(colors, 0)).toEqual([0, 1])
    expect(sameColor(colors, 2)).toEqual([2])
  })

  it('стіни не рахуються', () => {
    const wall = Uint8Array.from({ length: W * H }, (_, i) => (i % W < 9 ? 1 : 0))
    expect([...regionColors(regions, wall, picture()).slice(0, 3)]).toEqual([40, 90, 200])
  })
})
