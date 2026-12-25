import { describe, expect, it } from 'vitest'
import { createGame } from '../core'
import { MAPS } from './mapData'
import { coastPath, nationalBorders, sharedEdges } from './mapBorders'

const { map, view } = MAPS['europe']!

describe('державні кордони', () => {
  it('знаходить спільні відрізки лише між різними суходільними провінціями', () => {
    const edges = sharedEdges(map, view)
    expect(edges.length).toBeGreaterThan(500)
    for (const e of edges) {
      expect(e.a).not.toBe(e.b)
      expect(map.provinces[e.a]!.type).not.toBe('water')
      expect(map.provinces[e.b]!.type).not.toBe('water')
    }
  })

  it('без власників кордонів немає, на старті партії вони є', () => {
    expect(nationalBorders(map, view, {})).toBe('')
    expect(nationalBorders(map, view, createGame(map).owners)).not.toBe('')
  })

  it('кордон між двома провінціями зникає, коли їх має одна держава', () => {
    const { a, b } = sharedEdges(map, view)[0]!
    const split = nationalBorders(map, view, { [a]: 'FRA', [b]: 'GER' })
    const joined = nationalBorders(map, view, { [a]: 'FRA', [b]: 'FRA' })
    expect(joined.length).toBeLessThan(split.length)
  })

  it('геометрію рахує один раз', () => {
    expect(sharedEdges(map, view)).toBe(sharedEdges(map, view))
  })

  it('берегова лінія не містить внутрішніх меж, а спрощена коротша за повну', () => {
    const coast = coastPath(map, view)
    const land = Object.values(map.provinces).filter((p) => p.type !== 'water').map((p) => view.geometry[p.id]?.path ?? '').join('')
    expect(coast.length).toBeGreaterThan(0)
    expect(coast.length).toBeLessThan(land.length)
    expect(coastPath(map, view, 7).length).toBeLessThan(coast.length)
  })
})
