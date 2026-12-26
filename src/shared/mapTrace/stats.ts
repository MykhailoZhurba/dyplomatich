import type { Regions } from './types'

/** Підсумки по ділянках за один прохід: рамка, моменти для головної осі, спільні ребра пікселів */
export interface Stats {
  area: Int32Array
  x0: Int32Array
  y0: Int32Array
  x1: Int32Array
  y1: Int32Array
  sx: Float64Array
  sy: Float64Array
  sxx: Float64Array
  syy: Float64Array
  sxy: Float64Array
  /** Кількість спільних ребер пікселів двох ділянок */
  shared: (a: number, b: number) => number
}

export function regionStats({ width, height, count, labels }: Regions): Stats {
  const area = new Int32Array(count)
  const x0 = new Int32Array(count).fill(width)
  const y0 = new Int32Array(count).fill(height)
  const x1 = new Int32Array(count)
  const y1 = new Int32Array(count)
  const [sx, sy, sxx, syy, sxy] = Array.from({ length: 5 }, () => new Float64Array(count)) as [Float64Array, Float64Array, Float64Array, Float64Array, Float64Array]
  const borders = new Int32Array(count * count)
  const bump = (a: number, b: number): void => {
    if (a === b) return
    borders[a * count + b]!++
    borders[b * count + a]!++
  }
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = y * width + x
      const l = labels[i]!
      area[l]!++
      if (x < x0[l]!) x0[l] = x
      if (x > x1[l]!) x1[l] = x
      if (y < y0[l]!) y0[l] = y
      y1[l] = y
      sx[l]! += x
      sy[l]! += y
      sxx[l]! += x * x
      syy[l]! += y * y
      sxy[l]! += x * y
      if (x + 1 < width) bump(l, labels[i + 1]!)
      if (y + 1 < height) bump(l, labels[i + width]!)
    }
  }
  return { area, x0, y0, x1, y1, sx, sy, sxx, syy, sxy, shared: (a, b) => borders[a * count + b]! }
}
