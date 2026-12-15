import { describe, expect, it } from 'vitest'
import { checkPlayable } from '../../shared/mapCheck'
import { bundledDoc } from './bundledMaps'
import type { EditorDoc } from './mapEdit'
import { canFix, fixAll, fixIssue } from './mapFix'

const geo = { path: 'M0 0L10 0L10 10Z', label: [0, 0] as [number, number], unit: [0, 0] as [number, number], sc: [0, 0] as [number, number] }
function base(): EditorDoc {
  return {
    map: {
      id: 't', powers: ['A', 'B'],
      provinces: [
        { id: 'x', name: 'X', type: 'coast', supplyCenter: true, initialOwner: 'A' },
        { id: 'y', name: 'Y', type: 'land', supplyCenter: true, initialOwner: 'B' },
        { id: 'sea', name: 'S', type: 'water', supplyCenter: false }
      ],
      armyEdges: [['x', 'y']], fleetEdges: [['x', 'sea']],
      startUnits: [{ owner: 'A', type: 'fleet', at: 'x' }, { owner: 'B', type: 'army', at: 'y' }]
    },
    view: { width: 100, height: 100, powers: { A: { name: 'А', color: '#111111' }, B: { name: 'Б', color: '#222222' } }, geometry: { x: geo, y: geo, sea: geo } }
  }
}
const codes = (d: EditorDoc) => checkPlayable(d.map, d.view).map((i) => i.code)
const fixFirst = (d: EditorDoc, code: string) => {
  const issue = checkPlayable(d.map, d.view).find((i) => i.code === code)
  if (!issue) throw new Error(`немає ${code}`)
  expect(canFix(d, issue)).toBe(true)
  return fixIssue(d, issue)!
}

describe('mapFix', () => {
  it('база без помилок', () => expect(codes(base())).toEqual([]))

  it('прибирає зайву геометрію', () => {
    const d = base()
    d.view.geometry.ghost = geo
    expect(codes(fixFirst(d, 'orphanGeometry'))).toEqual([])
  })

  it('додає вигляд і назву держави', () => {
    const d = base()
    delete d.view.powers.B
    const fixed = fixFirst(d, 'noPowerLook')
    expect(fixed.view.powers.B?.name).toBe('B')
    expect(codes(fixed)).toEqual([])
    const blank = base()
    blank.view.powers.A!.name = ' '
    expect(fixFirst(blank, 'noPowerName').view.powers.A?.name).toBe('A')
  })

  it('прибирає ребра до невідомих провінцій і зайві береги', () => {
    const d = base()
    d.map.armyEdges.push(['x', 'nowhere'], ['y', 'x/nc'])
    expect(codes(fixAll(d))).toEqual([])
    expect(fixAll(d).map.armyEdges).toEqual([['x', 'y']])
  })

  it('виправляє стартові юніти', () => {
    const wrongType = base()
    wrongType.map.startUnits[1] = { owner: 'B', type: 'fleet', at: 'y' }
    expect(fixFirst(wrongType, 'badStartUnit').map.startUnits[1]).toEqual({ owner: 'B', type: 'army', at: 'y' })

    const foreign = base()
    foreign.map.startUnits[1] = { owner: 'A', type: 'army', at: 'y' }
    expect(codes(fixAll(foreign))).toEqual([])
    expect(fixAll(foreign).map.startUnits[1]?.owner).toBe('B')

    const dup = base()
    dup.map.startUnits.push({ owner: 'B', type: 'army', at: 'y' })
    expect(fixFirst(dup, 'startDup').map.startUnits).toHaveLength(2)

    const none = base()
    none.map.startUnits = none.map.startUnits.filter((u) => u.owner !== 'B')
    expect(fixFirst(none, 'noStartUnit').map.startUnits).toContainEqual({ owner: 'B', type: 'army', at: 'y' })
  })

  it('робить рідний ТЦК з провінції стартового юніта', () => {
    const d = base()
    d.map.provinces[1] = { id: 'y', name: 'Y', type: 'land', supplyCenter: false, initialOwner: 'B' }
    const fixed = fixFirst(d, 'noHomeCenter')
    expect(fixed.map.provinces[1]).toMatchObject({ supplyCenter: true, initialOwner: 'B' })
    expect(codes(fixed)).toEqual([])
  })

  it('виправляє помилки рушія: ТЦК у морі, армійське ребро в море', () => {
    const d = base()
    d.map.provinces[2] = { id: 'sea', name: 'S', type: 'water', supplyCenter: true, initialOwner: 'A' }
    d.map.armyEdges.push(['x', 'sea'])
    expect(codes(d)).toContain('engine')
    expect(codes(fixAll(d))).toEqual([])
  })

  it('море з сухопутними сусідами стає узбережжям, а не ізольованою провінцією', () => {
    const d = base()
    d.map.provinces.push({ id: 'z', name: 'Z', type: 'land', supplyCenter: false })
    d.view.geometry.z = geo
    d.map.armyEdges.push(['y', 'z'])
    d.map.provinces[1] = { id: 'y', name: 'Y', type: 'water', supplyCenter: false }
    d.map.startUnits = d.map.startUnits.filter((u) => u.at !== 'y')
    expect(codes(d)).toContain('engine')
    const fixed = fixAll(d)
    expect(fixed.map.provinces[1]?.type).toBe('coast')
    expect(fixed.map.armyEdges).toEqual([['x', 'y'], ['y', 'z']])
    expect(codes(fixed)).not.toContain('isolated')
    expect(codes(fixed)).not.toContain('engine')
  })

  it('армійське ребро моря з узбережжям стає флотським', () => {
    const d = base()
    d.map.provinces.push({ id: 'bay', name: 'B', type: 'water', supplyCenter: false })
    d.view.geometry.bay = geo
    d.map.armyEdges.push(['x', 'bay'])
    const fixed = fixAll(d)
    expect(fixed.map.provinces.find((p) => p.id === 'bay')?.type).toBe('water')
    expect(fixed.map.fleetEdges).toContainEqual(['x', 'bay'])
    expect(codes(fixed)).toEqual([])
  })

  it('не вигадує те, що треба робити вручну', () => {
    const d = base()
    delete d.view.geometry.y
    const issue = checkPlayable(d.map, d.view).find((i) => i.code === 'noGeometry')!
    expect(canFix(d, issue)).toBe(false)
    expect(fixAll(d)).toEqual(d)
  })

  it('не чіпає справні карти з комплекту', () => {
    const d = bundledDoc('europe')
    expect(fixAll(d)).toBe(d)
  })
})
