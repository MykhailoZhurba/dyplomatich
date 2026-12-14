import { describe, expect, it } from 'vitest'
import { createGame, type Unit } from '../core'
import { MAPS, demoMap, demoView } from './mapData'
import { CITY_BOX, FLEET_BOX, SQUAD_BOX, armySpot, boxesOverlap, facingOf, fleetSpot, inside, parsePolys, squadFits, squadSlots } from './unitSpots'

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

  it('флоти стартової позиції Європи не накривають міст', () => {
    const { map, view } = MAPS['europe']!
    const state = createGame(map)
    const cities = Object.values(map.provinces).flatMap((p) => (p.supplyCenter ? [view.geometry[p.id]!.sc] : []))
    for (const u of state.units.filter((x: Unit) => x.type === 'fleet')) {
      const at = fleetSpot(map, view, u)!
      expect(cities.filter((c) => boxesOverlap(at, FLEET_BOX, c, CITY_BOX)), `${u.id} у ${u.at}`).toEqual([])
    }
  })

  it('загін дивиться на чужу провінцію', () => {
    const state = createGame(demoMap)
    const army = state.units.find((u) => u.type === 'army')!
    expect(Number.isFinite(facingOf(demoMap, demoView, state, army))).toBe(true)
  })
})
