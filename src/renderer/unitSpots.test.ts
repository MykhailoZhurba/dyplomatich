import { describe, expect, it } from 'vitest'
import { createGame, type Unit } from '../core'
import { MAPS, demoMap, demoView } from './mapData'
import { CITY_BOX, FLEET_BOX, SQUAD_BOX, armySpot, boxesOverlap, facingOf, fleetSpot, inside, parsePolys, squadFits, squadSlots } from './unitSpots'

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

  it('флот у порту малюється у воді', () => {
    const state = createGame(demoMap)
    const seaPolys = (id: string) => parsePolys(demoView.geometry[id]!.path)
    for (const u of state.units.filter((x: Unit) => x.type === 'fleet')) {
      const p = fleetSpot(demoMap, demoView, u)!
      const water = Object.values(demoMap.provinces).filter((x) => x.type === 'water')
      expect(water.some((w) => inside(seaPolys(w.id), p))).toBe(true)
    }
  })

  it('на карті Європи кожен стартовий флот стоїть на воді', () => {
    const { map, view } = MAPS['europe']!
    const state = createGame(map)
    const water = Object.values(map.provinces).filter((x) => x.type === 'water').map((w) => parsePolys(view.geometry[w.id]!.path))
    const fleets = state.units.filter((x: Unit) => x.type === 'fleet')
    expect(fleets.length).toBeGreaterThan(0)
    for (const u of fleets) expect(water.some((polys) => inside(polys, fleetSpot(map, view, u)!))).toBe(true)
  })

  it('кожен загін Європи лежить цілком у своїй провінції (за потреби зменшений) і зазвичай не накриває міст', () => {
    const { map, view } = MAPS['europe']!
    const state = createGame(map)
    const cities = Object.values(map.provinces).flatMap((p) => (p.supplyCenter ? [view.geometry[p.id]!.sc] : []))
    let overlapping = 0
    for (const u of state.units.filter((x: Unit) => x.type === 'army')) {
      const spot = armySpot(map, view, u)!
      const polys = parsePolys(view.geometry[u.at]!.path)
      expect(squadFits(polys, spot.p, spot.scale), `${u.id} у ${u.at}`).toBe(true)
      const box = { l: SQUAD_BOX.l * spot.scale, r: SQUAD_BOX.r * spot.scale, t: SQUAD_BOX.t * spot.scale, b: SQUAD_BOX.b * spot.scale }
      if (cities.some((c) => boxesOverlap(spot.p, box, c, CITY_BOX))) overlapping++
    }
    expect(overlapping).toBeLessThanOrEqual(14) // лише крихітні провінції, де місто займає майже все
  })

  it('флоти стартової позиції Європи майже не накривають міст', () => {
    const { map, view } = MAPS['europe']!
    const state = createGame(map)
    const cities = Object.values(map.provinces).flatMap((p) => (p.supplyCenter ? [view.geometry[p.id]!.sc] : []))
    const covering = state.units.filter((u: Unit) => u.type === 'fleet' && cities.some((c) => boxesOverlap(fleetSpot(map, view, u)!, FLEET_BOX, c, CITY_BOX)))
    expect(covering.length).toBeLessThanOrEqual(2) // лише тісні береги, де місце ділять із сусіднім флотом
  })

  it('загін дивиться на чужу провінцію', () => {
    const state = createGame(demoMap)
    const army = state.units.find((u) => u.type === 'army')!
    expect(Number.isFinite(facingOf(demoMap, demoView, state, army))).toBe(true)
  })

  describe('флоти Європи разом', () => {
    const { map, view } = MAPS['europe']!
    const nodes = Object.keys(map.fleetAdj).sort()
    const spotOf = (at: string) => fleetSpot(map, view, { id: 'x', owner: 'GBR', type: 'fleet', at } as Unit)!
    const overlaps = (a: string, b: string) => boxesOverlap(spotOf(a), FLEET_BOX, spotOf(b), FLEET_BOX)
    const seaAt = (at: string): boolean => (map.fleetAdj[at] ?? []).some((n) => inside(parsePolys(view.geometry[n.split('/')[0]!]!.path), spotOf(at)))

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

    it('точка кожного флоту лежить у морі, сусідньому з його вузлом, і рахується швидко', () => {
      for (const at of nodes) {
        const sea = map.provinces[at.split('/')[0]!]?.type === 'water'
        const ok = sea ? inside(parsePolys(view.geometry[at]!.path), spotOf(at)) : seaAt(at)
        expect(ok, at).toBe(true)
      }
    })

    it('обчислення місць усіх флотів швидше за 500 мс', () => {
      const fresh = { ...view }
      const t = performance.now()
      fleetSpot(map, fresh, { id: 'x', owner: 'GBR', type: 'fleet', at: nodes[0]! } as Unit)
      expect(performance.now() - t).toBeLessThan(500)
    })
  })
})
