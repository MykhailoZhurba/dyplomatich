import { describe, expect, it } from 'vitest'
import { findBlobs, largestHole } from './blobs'

/** Маска з рядків: '#' це піксель плями */
const mask = (rows: string[]): { bits: Uint8Array; w: number } => ({ w: rows[0]!.length, bits: Uint8Array.from(rows.join(''), (c) => (c === '#' ? 1 : 0)) })
const blobsIn = (rows: string[]) => {
  const { bits, w } = mask(rows)
  return { ...findBlobs(bits, w), w }
}
const box = (w: number, h: number, inside: (x: number, y: number) => boolean) => findBlobs(Uint8Array.from({ length: w * h }, (_, i) => (inside(i % w, Math.floor(i / w)) ? 1 : 0)), w).list

describe('плями', () => {
  it('дотик кутом це одна пляма, проміжок це дві', () => {
    const { list, labels } = blobsIn(['##...', '..#..', '....#'])
    expect(list.map((b) => b.size)).toEqual([3, 1])
    expect(list[0]).toMatchObject({ x0: 0, x1: 2, y0: 0, y1: 1 })
    expect([...labels]).toEqual([1, 1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 2])
  })
  it('міряє пляму вздовж і впоперек, хоч як вона повернута', () => {
    const [bar] = box(60, 60, (x, y) => x >= 10 && x < 50 && y >= 20 && y < 24)
    expect(bar!.along).toBeCloseTo(40, 0)
    expect(bar!.across).toBeCloseTo(4, 0)
    const [slant] = box(60, 60, (x, y) => x + y >= 20 && x + y < 90 && Math.abs(x - y) <= 3)
    expect(slant!.along).toBeGreaterThan(45)
    expect(slant!.across).toBeLessThan(6)
  })
  it('штрих прямої риски не довший за неї, а літери удвічі довший', () => {
    const ratio = (b: { along: number; stroke: number } | undefined) => b!.stroke / b!.along
    expect(ratio(box(60, 60, (x, y) => x >= 10 && x < 50 && y >= 20 && y < 24)[0])).toBeLessThan(1.2)
    expect(ratio(box(60, 60, (x, y) => x + y >= 20 && x + y < 90 && Math.abs(x - y) <= 3)[0])).toBeLessThan(1.2)
    // літера Н: дві стійки й перекладина
    expect(ratio(box(30, 40, (x, y) => y >= 5 && y < 33 && ((x >= 5 && x < 9) || (x >= 20 && x < 24) || (y >= 17 && y < 21 && x >= 5 && x < 24)))[0])).toBeGreaterThan(2)
  })
  it('знаходить найбільшу дірку, а відкриту затоку дірою не вважає', () => {
    const o = blobsIn(['######', '#....#', '#.##.#', '######'])
    expect(largestHole(o.labels, o.w, 1, o.list[0]!)).toBe(6)
    const two = blobsIn(['#####', '#.#.#', '#.###', '#####'])
    expect(largestHole(two.labels, two.w, 1, two.list[0]!)).toBe(2)
    const p = blobsIn(['####', '#..#', '#..#'])
    expect(largestHole(p.labels, p.w, 1, p.list[0]!)).toBe(0)
  })
})
