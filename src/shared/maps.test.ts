import { describe, expect, it } from 'vitest'
import { applyMovePhase, createGame, provOf, validateMap } from '../core'
import { DEFAULT_MAP_ID, isMapId, MAPS } from './maps'

describe.each(Object.entries(MAPS))('карта %s', (_id, { map, view }) => {
  it('проходить перевірку карти', () => {
    expect(validateMap(map)).toEqual([])
  })

  it('має геометрію для кожної провінції і колір для кожної держави', () => {
    for (const id of Object.keys(map.provinces)) expect(view.geometry[id], id).toBeDefined()
    for (const p of map.powers) expect(view.powers[p]?.color, p).toBeDefined()
  })
})

describe('карта Європи', () => {
  const { map } = MAPS['europe']!
  const provinces = Object.values(map.provinces)

  it('має 7 держав, і в кожної є рідні ЦС із юнітом', () => {
    expect(map.powers).toHaveLength(7)
    const state = createGame(map)
    for (const p of map.powers) {
      const homes = provinces.filter((x) => x.supplyCenter && x.initialOwner === p)
      expect(homes.length, p).toBeGreaterThanOrEqual(3)
      expect(state.units.filter((u) => u.owner === p).length, p).toBe(homes.length)
    }
  })

  it('має багато нейтральних ЦС і по одному юніту на провінцію', () => {
    expect(provinces.filter((x) => x.supplyCenter && !x.initialOwner).length).toBeGreaterThanOrEqual(10)
    const at = createGame(map).units.map((u) => u.at)
    expect(new Set(at).size).toBe(at.length)
  })

  it('флоти стоять на узбережжі, а моря не мають ЦС', () => {
    for (const u of createGame(map).units) if (u.type === 'fleet') expect(map.provinces[provOf(u.at)]?.type).toBe('coast')
    expect(provinces.filter((x) => x.type === 'water' && x.supplyCenter)).toEqual([])
  })

  it('перший хід без наказів лишає всіх на місці', () => {
    const state = createGame(map)
    const { state: next } = applyMovePhase(map, state, [])
    expect(next.units.map((u) => u.at).sort()).toEqual(state.units.map((u) => u.at).sort())
  })
})

describe('береги й протоки Європи', () => {
  const { map } = MAPS['europe']!

  it('Рим має два береги, і флот не проходить крізь провінцію з моря в море', () => {
    expect(Object.keys(map.fleetAdj).filter((n) => n.startsWith('rome/')).sort()).toEqual(['rome/ec', 'rome/sc'])
    expect(map.fleetAdj['rome/sc']).toContain('tyrrhenian')
    expect(map.fleetAdj['rome/sc']).not.toContain('adriatic')
    expect(map.fleetAdj['rome/ec']).toContain('adriatic')
  })

  it('флот проходить Босфор і Дарданелли через Мармурове море', () => {
    expect(map.fleetAdj['black_sea']).toContain('marmara')
    expect(map.fleetAdj['marmara']).toContain('aegean')
  })

  it('армія переходить вузькі протоки: Гібралтар, Ересунн, Мессіна, Керч', () => {
    for (const [a, b] of [['andalusia', 'morocco'], ['copenhagen', 'skone'], ['apulia', 'sicily'], ['sevastopol', 'kuban']])
      expect(map.armyAdj[a!], `${a}-${b}`).toContain(b)
  })

  it('Швейцарія непрохідна: без сусідів, а наказ зайти в неї стає Hold', () => {
    expect(map.provinces['bern']?.impassable).toBe(true)
    expect(map.armyAdj['bern'] ?? []).toEqual([])
    expect(Object.values(map.armyAdj).flat()).not.toContain('bern')
    const state = createGame(map)
    const unit = state.units.find((u) => u.id && u.type === 'army' && u.at === 'munich')!
    const { state: next } = applyMovePhase(map, state, [{ type: 'move', unit: unit.id, to: 'bern' }])
    expect(next.units.find((u) => u.id === unit.id)?.at).toBe('munich')
  })

  it('усі провінції підписані регіонами без повторів назв', () => {
    const names = Object.values(map.provinces).map((p) => p.name)
    expect(new Set(names).size).toBe(names.length)
  })
})

describe('вибір карти', () => {
  it('приймає лише відомі id', () => {
    expect(isMapId(DEFAULT_MAP_ID)).toBe(true)
    expect(isMapId('demo')).toBe(true)
    expect(isMapId('__proto__')).toBe(false)
    expect(isMapId(42)).toBe(false)
  })
})
