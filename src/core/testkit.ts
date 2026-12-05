import { buildMap } from './map'
import { createGame } from './game'
import type { GameState, Node, Province, Unit, UnitType } from './types'

const prov = (id: string, type: Province['type'], extra: Partial<Province> = {}): Province => ({
  id,
  name: id,
  type,
  supplyCenter: false,
  ...extra
})

/**
 * Тестова карта. Хаб p0 межує з p1..p6, які утворюють кільце.
 * Море sA межує з p1..p3 та x/nc, море sB з p4..p6 та x/sc, sA межує з sB.
 * Рідні ЦС: P має p1, p2; Q має p4, p5. p6 нейтральний ЦС.
 */
export const testMap = buildMap({
  id: 'test',
  powers: ['P', 'Q', 'R'],
  provinces: [
    prov('p0', 'land'),
    prov('p1', 'coast', { supplyCenter: true, initialOwner: 'P' }),
    prov('p2', 'coast', { supplyCenter: true, initialOwner: 'P' }),
    prov('p3', 'coast'),
    prov('p4', 'coast', { supplyCenter: true, initialOwner: 'Q' }),
    prov('p5', 'coast', { supplyCenter: true, initialOwner: 'Q' }),
    prov('p6', 'coast', { supplyCenter: true }),
    prov('x', 'coast'),
    prov('sA', 'water'),
    prov('sB', 'water'),
    prov('r1', 'land', { supplyCenter: true, initialOwner: 'R' })
  ],
  armyEdges: [
    ...['p1', 'p2', 'p3', 'p4', 'p5', 'p6'].map((p): [string, string] => ['p0', p]),
    ['p1', 'p2'], ['p2', 'p3'], ['p3', 'p4'], ['p4', 'p5'], ['p5', 'p6'], ['p6', 'p1'],
    ['x', 'p0'], ['x', 'p3']
  ],
  fleetEdges: [
    ['p1', 'sA'], ['p2', 'sA'], ['p3', 'sA'], ['p4', 'sB'], ['p5', 'sB'], ['p6', 'sB'],
    ['sA', 'sB'], ['x/nc', 'sA'], ['x/sc', 'sB'], ['p1', 'p2'], ['p4', 'p5']
  ],
  startUnits: [
    { owner: 'P', type: 'army', at: 'p1' },
    { owner: 'Q', type: 'army', at: 'p4' },
    { owner: 'R', type: 'army', at: 'r1' }
  ]
})

/** Скорочення: [id, власник, тип, місце] */
export type U = [string, string, UnitType, Node]

export function stateWith(units: U[], patch: Partial<GameState> = {}): GameState {
  const base = createGame(testMap)
  const list: Unit[] = units.map(([id, owner, type, at]) => ({ id, owner, type, at, name: id }))
  return { ...base, units: list, ...patch }
}

export const at = (s: GameState, id: string): Node | undefined => s.units.find((u) => u.id === id)?.at
