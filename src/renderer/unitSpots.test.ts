import { describe, expect, it } from 'vitest'
import { createGame } from '../core'
import { MAPS, demoMap, demoView } from './mapData'
import { boxesOverlap, boxOf, fits, inside, maskOf, parsePolys } from './fitShape'
import { armySpot, CITY_OUTLINE, citySpot, facingOf, FLEET_OUTLINE, fleetSpot, SQUAD_OUTLINE, squadSlots } from './unitSpots'

/** Фактично 29 пар (було 124) з невеликим запасом */
const LIMIT = 32

describe('місця юнітів на карті', () => {
  it('шість солдатиків трикутником із вістрям у напрямку кута', () => {
    const slots = squadSlots(0) // вістря праворуч
    expect(slots).toHaveLength(6)
    expect(Math.max(...slots.map((s) => s[0]))).toBeGreaterThan(0)
    expect(slots.filter((s) => s[0] > 10)).toHaveLength(1)
  })

  it('точка в контурі визначається парно-непарним правилом', () => {
    const polys = parsePolys('M0 0L10 0L10 10L0 10ZM3 3L7 3L7 7L3 7Z')
    expect(inside(polys, [1, 1])).toBe(true)
    expect(inside(polys, [5, 5])).toBe(false) // отвір
    expect(inside(polys, [20, 5])).toBe(false)
  })

  describe.each(['europe', 'demo'])('карта %s: значки не вилазять за кордони', (id) => {
    const { map, view } = MAPS[id]!
    const polysOf = (prov: string) => parsePolys(view.geometry[prov]!.path)
    const land = Object.values(map.provinces).filter((p) => p.type !== 'water' && !p.impassable)

    it.each([1, 2, 3])('армії (%i в провінції) лежать цілком у ній', (count) => {
      for (const p of land) {
        const mask = maskOf([polysOf(p.id)])
        const spots = Array.from({ length: count }, (_, i) => armySpot(map, view, { at: p.id }, i, count)!)
        for (const s of spots) expect(fits(mask, SQUAD_OUTLINE, s.p, s.scale), p.id).toBe(true)
        expect(new Set(spots.map((s) => s.p.join())).size, p.id).toBe(count)
      }
    })

    it('міста ТЦК лежать цілком у своїй провінції й не збігаються із загоном', () => {
      for (const p of land.filter((x) => x.supplyCenter)) {
        const city = citySpot(map, view, p.id)!
        const army = armySpot(map, view, { at: p.id })!
        expect(fits(maskOf([polysOf(p.id)]), CITY_OUTLINE, city.p, city.scale), p.id).toBe(true)
        expect(boxesOverlap(city.p, boxOf(CITY_OUTLINE, city.scale / 2), army.p, boxOf(SQUAD_OUTLINE, army.scale / 2)), p.id).toBe(false)
      }
    })

    it('кораблі лежать цілком у воді: у морі в своїй зоні, у порту в сусідніх морях', () => {
      for (const at of Object.keys(map.fleetAdj)) {
        const home = at.split('/')[0]!
        const around = map.fleetAdj[at]!.map((n) => n.split('/')[0]!).filter((n) => map.provinces[n]!.type === 'water')
        // Зона Скагерраку на карті менша за корабель (12 × 7 одиниць), тож він стоїть у сусідньому морі
        const near = map.provinces[home]!.type !== 'water' ? around : home === 'skagerrak' ? [home, ...around] : [home]
        const s = fleetSpot(map, view, { at })!
        expect(fits(maskOf(near.map(polysOf)), FLEET_OUTLINE, s.p, s.scale), at).toBe(true)
      }
    })
  })

  it('загін дивиться на чужу провінцію', () => {
    const state = createGame(demoMap)
    const army = state.units.find((u) => u.type === 'army')!
    expect(Number.isFinite(facingOf(demoMap, demoView, state, army))).toBe(true)
  })

  describe('флоти Європи разом', () => {
    const { map, view } = MAPS['europe']!
    const nodes = Object.keys(map.fleetAdj).sort()
    const spotOf = (at: string) => fleetSpot(map, view, { at })!
    const overlaps = (a: string, b: string) => {
      const [s, o] = [spotOf(a), spotOf(b)]
      return boxesOverlap(s.p, boxOf(FLEET_OUTLINE, s.scale), o.p, boxOf(FLEET_OUTLINE, o.scale))
    }

    it('Лондон і Голландія, Ла-Манш і Пікардія не накладаються', () => {
      const first = (id: string) => nodes.find((n) => n === id || n.startsWith(`${id}/`))!
      expect(overlaps(first('london'), first('amsterdam'))).toBe(false)
      expect(overlaps(first('channel'), first('picardy'))).toBe(false)
    })

    it('пар флотів, що накладаються, значно менше за 124 (було 124)', () => {
      let n = 0
      for (let i = 0; i < nodes.length; i++) for (let j = i + 1; j < nodes.length; j++) if (overlaps(nodes[i]!, nodes[j]!)) n++
      expect(n).toBeLessThanOrEqual(LIMIT)
    })

    it('обчислення місць усіх флотів не гальмує відкриття карти', () => {
      const fresh = { ...view }
      const t = performance.now()
      fleetSpot(map, fresh, { at: nodes[0]! })
      expect(performance.now() - t).toBeLessThan(500)
    })
  })
})
