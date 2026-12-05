import { describe, expect, it } from 'vitest'
import { createGame, defaultUnitName, nextDefaultName, renameUnit, unitLabel, applyFormPhase } from '.'
import { testMap, stateWith } from './testkit'

describe('імена юнітів', () => {
  it('типові імена: жіночий рід для армії, чоловічий для флоту, числовий запас після 30', () => {
    expect(defaultUnitName('army', 1)).toBe('Перша армія')
    expect(defaultUnitName('fleet', 2)).toBe('Другий флот')
    expect(defaultUnitName('army', 30)).toBe('Тридцята армія')
    expect(defaultUnitName('fleet', 30)).toBe('Тридцятий флот')
    expect(defaultUnitName('army', 31)).toBe('31-ша армія')
    expect(defaultUnitName('fleet', 31)).toBe('31-й флот')
  })

  it('на старті кожна держава нумерує армії й флоти окремо', () => {
    const g = createGame(testMap)
    for (const p of testMap.powers) {
      const mine = g.units.filter((u) => u.owner === p)
      for (const type of ['army', 'fleet'] as const) {
        const names = mine.filter((u) => u.type === type).map((u) => u.name)
        expect(names).toEqual(names.map((_, i) => defaultUnitName(type, i + 1)))
      }
    }
    expect(g.units.every((u) => u.name)).toBe(true)
  })

  it('береться найменший вільний номер, звільнений номер використовується знову', () => {
    const s = stateWith([])
    const units = [
      { id: 'a', owner: 'P', type: 'army' as const, at: 'x', name: 'Перша армія' },
      { id: 'b', owner: 'P', type: 'army' as const, at: 'y', name: 'Третя армія' },
      { id: 'c', owner: 'Q', type: 'army' as const, at: 'z', name: 'Перша армія' }
    ]
    expect(nextDefaultName(units, 'P', 'army')).toBe('Друга армія')
    expect(nextDefaultName(units, 'P', 'fleet')).toBe('Перший флот')
    expect(nextDefaultName(units, 'Q', 'army')).toBe('Друга армія')
    expect(s.units).toEqual([])
  })

  it('нова збудована армія отримує імена за номерами, що звільнилися', () => {
    const g = createGame(testMap)
    const power = testMap.powers[0] as string
    const mine = g.units.filter((u) => u.owner === power && u.type === 'army')
    expect(mine.length).toBeGreaterThan(0)
    // Без одного юніта держава має право збудувати його знову на рідному ЦС
    const lost = mine[0]!
    const s = { ...g, units: g.units.filter((u) => u.id !== lost.id), phase: 'form' as const }
    const next = applyFormPhase(testMap, s, { builds: [{ owner: power, type: 'army', at: lost.at }], disbands: [] })
    expect(next.units.find((u) => u.owner === power && u.at === lost.at)?.name).toBe(lost.name)
  })

  it('юніт без імені (старий стан) не ламає показ', () => {
    expect(unitLabel({ id: 'u7', type: 'fleet', name: undefined as unknown as string })).toBe('Флот u7')
    expect(nextDefaultName([{ id: 'u1', owner: 'P', type: 'army', at: 'x' } as never], 'P', 'army')).toBe('Перша армія')
  })

  describe('перейменування', () => {
    const base = createGame(testMap)
    const mine = base.units[0]!

    it('власний юніт: ім’я обрізається по краях, стан не мутується', () => {
      const next = renameUnit(base, mine.owner, mine.id, '  Залізна  ')
      expect(next.units.find((u) => u.id === mine.id)?.name).toBe('Залізна')
      expect(base.units[0]?.name).toBe(mine.name)
    })

    it('чужий юніт відхиляється', () => {
      const other = testMap.powers.find((p) => p !== mine.owner) as string
      expect(() => renameUnit(base, other, mine.id, 'X')).toThrow()
    })

    it('ім’я довше за 30 символів відхиляється, рівно 30 дозволено', () => {
      expect(() => renameUnit(base, mine.owner, mine.id, 'я'.repeat(31))).toThrow()
      expect(renameUnit(base, mine.owner, mine.id, 'я'.repeat(30)).units[0]?.name).toHaveLength(30)
    })

    it('порожнє ім’я повертає типове', () => {
      const renamed = renameUnit(base, mine.owner, mine.id, 'Інша')
      const reset = renameUnit(renamed, mine.owner, mine.id, '   ')
      expect(reset.units[0]?.name).toBe(mine.name)
    })
  })
})
