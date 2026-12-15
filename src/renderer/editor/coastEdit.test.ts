import { describe, expect, it } from 'vitest'
import { addCoast, coastNeighbors, listCoasts, removeCoast, renameCoast, setCoastName, toggleCoastEdge } from './coastEdit'
import { setStartCoast, setStartUnit, startUnitCoast, startUnitKind, type EditorDoc } from './mapEdit'

const geo = { path: 'M0 0L10 0L10 10Z', label: [0, 0] as [number, number], unit: [0, 0] as [number, number], sc: [0, 0] as [number, number] }
function base(): EditorDoc {
  return {
    map: {
      id: 't', powers: ['A', 'B'],
      provinces: [
        { id: 'x', name: 'X', type: 'coast', supplyCenter: true, initialOwner: 'A' },
        { id: 'z', name: 'Z', type: 'coast', supplyCenter: false },
        { id: 'l', name: 'L', type: 'land', supplyCenter: false },
        { id: 'n', name: 'N', type: 'water', supplyCenter: false },
        { id: 's', name: 'S', type: 'water', supplyCenter: false }
      ],
      armyEdges: [['x', 'l']], fleetEdges: [['x', 'n'], ['x', 's'], ['z', 'x']],
      startUnits: [{ owner: 'A', type: 'fleet', at: 'x' }]
    },
    view: { width: 100, height: 100, powers: { A: { name: 'А', color: '#111111' }, B: { name: 'Б', color: '#222222' } }, geometry: { x: geo, z: geo, l: geo, n: geo, s: geo } }
  }
}
const ok = (r: { ok: boolean; doc?: EditorDoc; error?: string }) => { if (!r.ok) throw new Error(r.error); return r.doc! }

describe('coastEdit', () => {
  it('перший берег переносить цілі флотські ребра й стартовий флот', () => {
    const d = ok(addCoast(base(), 'x', 'sc'))
    expect(d.map.fleetEdges).toEqual([['x/sc', 'n'], ['x/sc', 's'], ['z', 'x/sc']])
    expect(d.map.startUnits[0]!.at).toBe('x/sc')
    expect(d.map.armyEdges).toEqual([['x', 'l']])
    expect(listCoasts(d, 'x')).toEqual(['sc'])
  })
  it('наступний берег без ребер даних не змінює; повтор і поганий суфікс відхиляються', () => {
    const d = ok(addCoast(base(), 'x', 'sc'))
    expect(ok(addCoast(d, 'x', 'nc'))).toBe(d)
    expect(addCoast(d, 'x', 'sc').ok).toBe(false)
    expect(addCoast(base(), 'x', 'NC').ok).toBe(false)
    expect(addCoast(base(), 'x', 'abcde').ok).toBe(false)
    expect(addCoast(base(), 'x', 'nc', ['nc']).ok).toBe(false)
    expect(addCoast(base(), 'l', 'nc').ok).toBe(false)
  })
  it('toggleCoastEdge додає й прибирає ребро берега', () => {
    let d = ok(addCoast(base(), 'x', 'sc'))
    d = ok(toggleCoastEdge(d, 'x', 'nc', 's'))
    expect(listCoasts(d, 'x')).toEqual(['nc', 'sc'])
    expect(coastNeighbors(d, 'x', 'nc')).toEqual(['s'])
    d = ok(toggleCoastEdge(d, 'x', 'nc', 's'))
    expect(coastNeighbors(d, 'x', 'nc')).toEqual([])
    expect(listCoasts(d, 'x')).toEqual(['sc'])
  })
  it('ребро між берегами двох розділених провінцій', () => {
    let d = ok(addCoast(base(), 'x', 'ec'))
    d = ok(toggleCoastEdge(d, 'x', 'ec', 'z/wc'))
    expect(coastNeighbors(d, 'x', 'ec')).toContain('z/wc')
  })
  it('toggleCoastEdge без берегів спершу розділяє провінцію', () => {
    const d = ok(toggleCoastEdge(base(), 'x', 'nc', 'n'))
    expect(d.map.fleetEdges.filter((e) => e.includes('x'))).toEqual([])
    expect(coastNeighbors(d, 'x', 'nc').sort()).toEqual(['s', 'z']) // n уже було, тож ребро прибрано
    expect(d.map.startUnits[0]!.at).toBe('x/nc')
  })
  it('toggleCoastEdge відхиляє сушу, себе і не-узбережжя', () => {
    expect(toggleCoastEdge(base(), 'x', 'nc', 'l').ok).toBe(false)
    expect(toggleCoastEdge(base(), 'x', 'nc', 'x').ok).toBe(false)
    expect(toggleCoastEdge(base(), 'l', 'nc', 'n').ok).toBe(false)
    expect(toggleCoastEdge(base(), 'x', 'NC', 'n').ok).toBe(false)
  })
  it('renameCoast оновлює ребра й юніт; зайнятий суфікс відхиляється', () => {
    let d = ok(addCoast(base(), 'x', 'sc'))
    d = ok(toggleCoastEdge(d, 'x', 'nc', 's'))
    const r = ok(renameCoast(d, 'x', 'sc', 'sw'))
    expect(listCoasts(r, 'x')).toEqual(['nc', 'sw'])
    expect(r.map.startUnits[0]!.at).toBe('x/sw')
    expect(renameCoast(d, 'x', 'sc', 'nc').ok).toBe(false)
    expect(renameCoast(d, 'x', 'zz', 'qq').ok).toBe(false)
  })
  it('removeCoast: юніт переходить на інший берег, ребра берега зникають', () => {
    let d = ok(addCoast(base(), 'x', 'sc'))
    d = ok(toggleCoastEdge(d, 'x', 'nc', 's'))
    const r = ok(removeCoast(d, 'x', 'sc'))
    expect(listCoasts(r, 'x')).toEqual(['nc'])
    expect(r.map.startUnits[0]!.at).toBe('x/nc')
    expect(r.map.fleetEdges).toEqual([['x/nc', 's']])
  })
  it('removeCoast останнього берега повертає цілу провінцію без дублікатів і петель', () => {
    let d = ok(addCoast(base(), 'x', 'sc'))
    d = ok(toggleCoastEdge(d, 'x', 'sc', 'z/ec')) // z розділена: берег-берег
    d = { ...d, map: { ...d.map, fleetEdges: [...d.map.fleetEdges, ['x/sc', 'x/sc'], ['n', 'x/sc']] } }
    const r = ok(removeCoast(d, 'x', 'sc'))
    expect(listCoasts(r, 'x')).toEqual([])
    expect(r.map.startUnits[0]!.at).toBe('x')
    expect(r.map.fleetEdges.filter((e) => e.includes('x')).map((e) => e.join('|')).sort()).toEqual(['x|n', 'x|s', 'x|z/ec', 'z|x'])
    expect(r.map.fleetEdges.some((e) => e[0] === e[1])).toBe(false)
    expect(removeCoast(r, 'x', 'sc').ok).toBe(false)
  })
  it('стартовий юніт: видно на березі, переставляється й ставиться на розділену провінцію', () => {
    let d = ok(addCoast(base(), 'x', 'sc'))
    d = ok(toggleCoastEdge(d, 'x', 'nc', 's'))
    expect(startUnitKind(d, 'x')).toBe('fleet')
    expect(startUnitCoast(d, 'x')).toBe('sc')
    expect(startUnitCoast(setStartCoast(d, 'x', 'nc'), 'x')).toBe('nc')
    expect(setStartCoast(d, 'x', 'zz')).toBe(d)
    expect(startUnitKind(setStartUnit(d, 'x', 'none'), 'x')).toBe('none')
    expect(setStartUnit(d, 'x', 'army').map.startUnits).toEqual([{ owner: 'A', type: 'army', at: 'x' }])
    const again = setStartUnit(setStartUnit(d, 'x', 'none'), 'x', 'fleet')
    expect(startUnitCoast(again, 'x')).toBe('nc')
  })

  describe('назви берегів', () => {
    const named = () => setCoastName(ok(toggleCoastEdge(ok(addCoast(base(), 'x', 'nc')), 'x', 'sc', 's')), 'x', 'nc', 'Північний берег', 'North Coast')
    const namesOf = (d: EditorDoc) => d.map.provinces.find((p) => p.id === 'x')!.coastNames

    it('задає українську й англійську назви; порожня англійська ключ не лишає', () => {
      expect(namesOf(named())).toEqual({ nc: { name: 'Північний берег', nameEn: 'North Coast' } })
      expect(namesOf(setCoastName(named(), 'x', 'nc', 'Берег', ''))).toEqual({ nc: { name: 'Берег' } })
    })
    it('порожня назва прибирає запис і ключ coastNames, вихідний документ не змінюється', () => {
      const d = named()
      const cleared = setCoastName(d, 'x', 'nc', '  ', 'x')
      expect('coastNames' in cleared.map.provinces[0]!).toBe(false)
      expect(namesOf(d)).toBeDefined()
    })
    it('берег без ребер втрачає назву', () => {
      const withNames = named()
      const d: EditorDoc = { ...withNames, map: { ...withNames.map, startUnits: [] } } // стартовий юніт теж тримає берег у даних
      const edge = coastNeighbors(d, 'x', 'nc')
      const bare = edge.reduce((acc, n) => ok(toggleCoastEdge(acc, 'x', 'nc', n)), d)
      expect(namesOf(bare)).toBeUndefined()
    })
    it('обрізає назву до 40 символів', () => {
      expect([...namesOf(setCoastName(named(), 'x', 'nc', 'я'.repeat(60), ''))!.nc!.name]).toHaveLength(40)
    })
    it('перейменування суфікса переносить назву, видалення берега прибирає її', () => {
      const d = named()
      expect(namesOf(ok(renameCoast(d, 'x', 'nc', 'wc')))).toEqual({ wc: { name: 'Північний берег', nameEn: 'North Coast' } })
      const gone = ok(removeCoast(d, 'x', 'nc'))
      expect('coastNames' in gone.map.provinces[0]!).toBe(false)
    })
  })
})
