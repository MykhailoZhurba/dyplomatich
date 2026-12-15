import { describe, expect, it } from 'vitest'
import { applyAdminEdit, canPlace, placeOptions, standNodes } from './adminEdit'
import { createGame } from './game'
import { stateWith, testMap } from './testkit'
import type { GameState } from './types'

const s0 = createGame(testMap)
const edit = (s: GameState, e: Parameters<typeof applyAdminEdit>[2]) => applyAdminEdit(testMap, s, e)
const unitAt = (s: GameState, id: string) => s.units.find((u) => u.id === id)?.at

describe('адмін-правка: де може стояти юніт', () => {
  it('армія стоїть на суходолі й узбережжі, не в морі', () => {
    expect(standNodes(testMap, 'army', 'p0')).toEqual(['p0'])
    expect(standNodes(testMap, 'army', 'sA')).toEqual([])
  })
  it('флот: море, берег, а в розділеній провінції по вузлу на кожен берег; на суходолі ніде', () => {
    expect(standNodes(testMap, 'fleet', 'sA')).toEqual(['sA'])
    expect(standNodes(testMap, 'fleet', 'x').sort()).toEqual(['x/nc', 'x/sc'])
    expect(standNodes(testMap, 'fleet', 'p0')).toEqual([])
  })
  it('непрохідна провінція не приймає нікого', () => {
    const map = { ...testMap, provinces: { ...testMap.provinces, p0: { ...testMap.provinces['p0']!, impassable: true } } }
    expect(standNodes(map, 'army', 'p0')).toEqual([])
  })
})

describe('адмін-правка: перестановка', () => {
  const s = stateWith([['a', 'P', 'army', 'p1'], ['b', 'Q', 'army', 'p4'], ['f', 'P', 'fleet', 'x/nc']], { alliances: [{ a: 'P', b: 'R', announced: false }] })

  it('армія йде в будь-яку вільну провінцію, не лише сусідню', () => {
    expect(unitAt(edit(s, { t: 'move', unit: 'a', to: 'p5' }), 'a')).toBe('p5')
  })
  it('армія не стає в море, флот не стає в «x» без берега чи на суходіл', () => {
    expect(() => edit(s, { t: 'move', unit: 'a', to: 'sA' })).toThrow('Туди не можна поставити цей юніт')
    expect(() => edit(s, { t: 'move', unit: 'f', to: 'x' })).toThrow('Туди не можна поставити цей юніт')
    expect(() => edit(s, { t: 'move', unit: 'f', to: 'p0' })).toThrow('Туди не можна поставити цей юніт')
  })
  it('флот може перейти на інший берег тієї самої провінції', () => {
    expect(unitAt(edit(s, { t: 'move', unit: 'f', to: 'x/sc' }), 'f')).toBe('x/sc')
  })
  it('той самий вузол відхиляється', () => {
    expect(() => edit(s, { t: 'move', unit: 'a', to: 'p1' })).toThrow('Юніт уже там')
  })
  it('на свій юніт чи на ворожий не можна, на союзний можна', () => {
    const own = stateWith([['a', 'P', 'army', 'p1'], ['c', 'P', 'army', 'p2'], ['b', 'Q', 'army', 'p4'], ['r', 'R', 'army', 'p5']], { alliances: [{ a: 'P', b: 'R', announced: false }] })
    expect(() => edit(own, { t: 'move', unit: 'a', to: 'p2' })).toThrow('Провінцію зайнято')
    expect(() => edit(own, { t: 'move', unit: 'a', to: 'p4' })).toThrow('Провінцію зайнято')
    expect(unitAt(edit(own, { t: 'move', unit: 'a', to: 'p5' }), 'a')).toBe('p5')
    expect(() => edit({ ...own, alliances: [] }, { t: 'move', unit: 'a', to: 'p5' })).toThrow('Провінцію зайнято')
  })
  it('невідомий юніт чи провінція', () => {
    expect(() => edit(s, { t: 'move', unit: 'zz', to: 'p5' })).toThrow('Такого юніта немає')
    expect(() => edit(s, { t: 'move', unit: 'a', to: 'nowhere' })).toThrow('Такої провінції немає')
  })
  it('непрохідна провінція відхиляється', () => {
    const map = { ...testMap, provinces: { ...testMap.provinces, p3: { ...testMap.provinces['p3']!, impassable: true } } }
    expect(() => applyAdminEdit(map, s, { t: 'move', unit: 'a', to: 'p3' })).toThrow('Туди не можна поставити цей юніт')
  })
  it('canPlace і placeOptions узгоджені', () => {
    expect(canPlace(s, 'P', 'p4')).toBe(false)
    expect(canPlace(s, 'P', 'p5')).toBe(true)
    expect(placeOptions(testMap, s0, 'P', 'fleet')).toContain('x/sc')
    expect(placeOptions(testMap, s, 'P', 'fleet')).not.toContain('x/sc')
    expect(placeOptions(testMap, s, 'P', 'army')).not.toContain('sA')
  })
})

describe('адмін-правка: додати, прибрати, власник', () => {
  it('додає юніт з наступним id, лічильником і типовим іменем', () => {
    const s = stateWith([['a', 'P', 'army', 'p1']], { nextUnitId: 7 })
    const next = edit(s, { t: 'add', owner: 'P', type: 'army', at: 'p2' })
    expect(next.units.at(-1)).toEqual({ id: 'u7', owner: 'P', type: 'army', at: 'p2', name: 'Перша армія' })
    expect(next.nextUnitId).toBe(8)
    expect(edit(next, { t: 'add', owner: 'P', type: 'army', at: 'p3' }).units.at(-1)?.name).toBe('Друга армія')
  })
  it('невідома чи вибула держава відхиляється', () => {
    const s = stateWith([], { eliminated: ['Q'] })
    expect(() => edit(s, { t: 'add', owner: 'Z', type: 'army', at: 'p2' })).toThrow('Такої держави немає')
    expect(() => edit(s, { t: 'add', owner: 'Q', type: 'army', at: 'p2' })).toThrow('Держава вибула')
  })
  it('прибирає юніт зі стану й з відступів', () => {
    const a = { id: 'a', owner: 'P', type: 'army' as const, at: 'p1', name: 'a' }
    const d = { id: 'd', owner: 'Q', type: 'army' as const, at: 'p4', name: 'd' }
    const s = stateWith([['a', 'P', 'army', 'p1']], { retreats: [{ unit: d, attackFrom: 'p5' }] })
    expect(edit(s, { t: 'remove', unit: a.id }).units).toEqual([])
    expect(edit(s, { t: 'remove', unit: 'd' }).retreats).toEqual([])
    expect(() => edit(s, { t: 'remove', unit: 'zz' })).toThrow('Такого юніта немає')
  })
  it('змінює власника суходолу, ТЦК і робить нейтральною', () => {
    expect(edit(s0, { t: 'owner', province: 'p0', owner: 'Q' }).owners['p0']).toBe('Q')
    expect(edit(s0, { t: 'owner', province: 'p1', owner: 'Q' }).owners['p1']).toBe('Q')
    expect(edit(s0, { t: 'owner', province: 'p1', owner: null }).owners['p1']).toBeNull()
  })
  it('море й невідома провінція відхиляються', () => {
    expect(() => edit(s0, { t: 'owner', province: 'sA', owner: 'P' })).toThrow('Морем ніхто не володіє')
    expect(() => edit(s0, { t: 'owner', province: 'zz', owner: 'P' })).toThrow('Такої провінції немає')
    expect(() => edit(s0, { t: 'owner', province: 'p0', owner: 'Z' })).toThrow('Такої держави немає')
  })
  it('не чіпає фазу, вибування, переможців і ліміт; вхідний стан не змінюється', () => {
    const s = stateWith([['a', 'P', 'army', 'p1']], { eliminated: ['R'], phase: 'form', winners: [] })
    const frozen = JSON.stringify(s)
    for (const e of [
      { t: 'owner', province: 'p6', owner: 'P' },
      { t: 'add', owner: 'P', type: 'army', at: 'p2' },
      { t: 'move', unit: 'a', to: 'p3' },
      { t: 'remove', unit: 'a' }
    ] as const) {
      const n = edit(s, e)
      expect(n.phase).toBe('form')
      expect(n.eliminated).toEqual(['R'])
      expect(n.winners).toEqual([])
      expect(n.scSnapshot).toBe(s.scSnapshot)
    }
    expect(JSON.stringify(s)).toBe(frozen)
  })
})
