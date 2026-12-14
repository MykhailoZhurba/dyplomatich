import { describe, expect, it } from 'vitest'
import { createGame, type Unit } from '../core'
import { MAPS, demoMap, demoView } from './mapData'
import { CITY_BOX, FLEET_BOX, SQUAD_BOX, armySpot, boxesOverlap, facingOf, fleetSpot, inside, parsePolys, squadSlots } from './unitSpots'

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

  it('армії й флоти стартової позиції Європи не накривають значки міст', () => {
    const { map, view } = MAPS['europe']!
    const state = createGame(map)
    const cities = Object.values(map.provinces).flatMap((p) => (p.supplyCenter ? [view.geometry[p.id]!.sc] : []))
    for (const u of state.units) {
      const at = (u.type === 'fleet' ? fleetSpot(map, view, u) : armySpot(map, view, u))!
      const box = u.type === 'fleet' ? FLEET_BOX : SQUAD_BOX
      expect(cities.filter((c) => boxesOverlap(at, box, c, CITY_BOX)), `${u.id} у ${u.at}`).toEqual([])
    }
  })

  it('загін дивиться на чужу провінцію', () => {
    const state = createGame(demoMap)
    const army = state.units.find((u) => u.type === 'army')!
    expect(Number.isFinite(facingOf(demoMap, demoView, state, army))).toBe(true)
  })
})
