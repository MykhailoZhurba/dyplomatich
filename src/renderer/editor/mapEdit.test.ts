import { describe, expect, it } from 'vitest'
import { MAPS } from '../mapData'
import { hasEdge, moveVertex, neighborsOf, setGeometry, setProvince, setStartUnit, splitProvince, startUnitKind, toggleEdge, validateDoc, type EditorDoc } from './mapEdit'
import { parsePath, serializePath } from './path'

// Два квадрати поруч і море знизу; спільна межа x=10
const sq = (x0: number, y0: number, x1: number, y1: number) => `M${x0} ${y0}L${x1} ${y0}L${x1} ${y1}L${x0} ${y1}Z`
const geo = (path: string) => ({ path, label: [0, 0] as [number, number], unit: [0, 0] as [number, number], sc: [0, 0] as [number, number] })

function tiny(): EditorDoc {
  return {
    map: {
      id: 't', powers: ['P'],
      provinces: [
        { id: 'a', name: 'А', type: 'coast', supplyCenter: true, initialOwner: 'P' },
        { id: 'b', name: 'Б', type: 'land', supplyCenter: false },
        { id: 'sea', name: 'Море', type: 'water', supplyCenter: false }
      ],
      armyEdges: [['a', 'b']], fleetEdges: [['a', 'sea']],
      startUnits: [{ owner: 'P', type: 'army', at: 'a' }]
    },
    view: { width: 100, height: 100, powers: { P: { name: 'П', color: '#fff' } },
      geometry: { a: geo(sq(0, 0, 10, 10)), b: geo(sq(10, 0, 20, 10)), sea: geo(sq(0, 10, 20, 20)) } }
  }
}

describe('path', () => {
  it('розбирає й записує шлях без змін', () => {
    const d = 'M1 2L3 4L5 -6ZM7 8L9 10L11 12Z'
    expect(serializePath(parsePath(d)!)).toBe(d)
  })
  it('відхиляє невідомі команди', () => {
    expect(parsePath('M0 0C1 1 2 2 3 3Z')).toBeNull()
  })
  it('усі контури вбудованих карт розбираються й записуються', () => {
    for (const pack of Object.values(MAPS)) {
      for (const g of Object.values(pack.view.geometry)) {
        const rings = parsePath(g.path)
        expect(rings).not.toBeNull()
        // H/V (демо) записуються як L, тому перевіряємо повторний розбір
        expect(parsePath(serializePath(rings!))).toEqual(rings)
      }
    }
  })
  it('контури Європи записуються символ у символ', () => {
    for (const g of Object.values(MAPS['europe']!.view.geometry)) expect(serializePath(parsePath(g.path)!)).toBe(g.path)
  })
})

describe('властивості', () => {
  it('змінює назву, не чіпаючи вихідний об’єкт', () => {
    const doc = tiny()
    const next = setProvince(doc, 'b', { name: 'Нова' })
    expect(next.map.provinces[1]!.name).toBe('Нова')
    expect(doc.map.provinces[1]!.name).toBe('Б')
  })
  it('море втрачає ЦС, власника і стартових юнітів', () => {
    const doc = setProvince(tiny(), 'a', { type: 'water' })
    const a = doc.map.provinces[0]!
    expect(a.supplyCenter).toBe(false)
    expect(a.initialOwner).toBeUndefined()
    expect(doc.map.startUnits).toEqual([])
  })
  it('стартовий юніт ставиться власнику провінції й знімається', () => {
    let doc = setStartUnit(tiny(), 'a', 'fleet')
    expect(startUnitKind(doc, 'a')).toBe('fleet')
    expect(doc.map.startUnits).toHaveLength(1)
    doc = setStartUnit(doc, 'a', 'none')
    expect(startUnitKind(doc, 'a')).toBe('none')
  })
  it('геометрія: необов’язкове поле прибирається через undefined', () => {
    const doc = setGeometry(setGeometry(tiny(), 'a', { rot: 30 }), 'a', { rot: undefined })
    expect('rot' in doc.view.geometry['a']!).toBe(false)
  })
})

describe('ребра', () => {
  it('додає симетрично без дублів і прибирає в будь-якому порядку', () => {
    let doc = toggleEdge(tiny(), 'army', 'b', 'a')
    expect(doc.map.armyEdges).toEqual([])
    doc = toggleEdge(doc, 'army', 'a', 'b')
    doc = toggleEdge(doc, 'fleet', 'sea', 'b')
    expect(hasEdge(doc, 'army', 'b', 'a')).toBe(true)
    expect(doc.map.armyEdges).toHaveLength(1)
    expect(hasEdge(doc, 'fleet', 'b', 'sea')).toBe(true)
  })
  it('береги окремо від цілих сусідів', () => {
    const doc = tiny()
    doc.map.fleetEdges.push(['a/nc', 'sea'])
    const n = neighborsOf(doc, 'fleet', 'a')
    expect(n.whole).toEqual(['sea'])
    expect(n.coast).toEqual([['a/nc', 'sea']])
  })
})

describe('moveVertex', () => {
  it('переносить спільну вершину в обох провінціях', () => {
    const doc = moveVertex(tiny(), [10, 0], [12, -3])
    expect(doc.view.geometry['a']!.path).toContain('12 -3')
    expect(doc.view.geometry['b']!.path).toContain('12 -3')
    expect(doc.view.geometry['sea']!.path).not.toContain('12 -3')
  })
  it('не чіпає нічого, якщо вершини немає', () => {
    const doc = tiny()
    expect(moveVertex(doc, [5, 5], [6, 6])).toEqual(doc)
  })
})

describe('splitProvince', () => {
  // Квадрат 0..10: вершини 0:(0,0) 1:(10,0) 2:(10,10) 3:(0,10); перетин 0–2 по діагоналі
  const bigDoc = (): EditorDoc => {
    const doc = tiny()
    doc.view.geometry['a'] = geo('M0 0L5 0L10 0L10 10L5 10L0 10Z') // вершини 0..5
    return doc
  }
  it('розрізає на дві провінції зі спільною межею й ребрами', () => {
    const r = splitProvince(bigDoc(), 'a', 0, 1, 4, 'a2', 'А-2')
    expect(r.ok).toBe(true)
    if (!r.ok) return
    const { map, view } = r.doc
    expect(map.provinces.map((p) => p.id)).toContain('a2')
    expect(map.provinces.find((p) => p.id === 'a2')).toMatchObject({ type: 'coast', supplyCenter: false })
    expect(hasEdge(r.doc, 'army', 'a', 'a2')).toBe(true)
    expect(hasEdge(r.doc, 'fleet', 'a', 'a2')).toBe(true)
    // сусід b (x=10..20) торкається лише правої половини
    const withB = ['a', 'a2'].filter((id) => hasEdge(r.doc, 'army', id, 'b'))
    expect(withB).toHaveLength(1)
    expect(view.geometry['a2']).toBeDefined()
    expect(validateDoc(r.doc).filter((e) => e.includes('геометр'))).toEqual([])
  })
  it('вимагає вільного id й коректних вершин', () => {
    expect(splitProvince(bigDoc(), 'a', 0, 1, 4, 'b', 'X').ok).toBe(false)
    expect(splitProvince(bigDoc(), 'a', 0, 1, 2, 'x', 'X').ok).toBe(false)
    expect(splitProvince(bigDoc(), 'a', 0, 1, 4, 'Bad Id', 'X').ok).toBe(false)
    expect(splitProvince(bigDoc(), 'a', 0, 1, 4, 'x', ' ').ok).toBe(false)
  })
  it('море розрізається без армійського ребра між половинами', () => {
    const doc = tiny()
    doc.view.geometry['sea'] = geo('M0 10L10 10L20 10L20 20L10 20L0 20Z')
    const r = splitProvince(doc, 'sea', 0, 1, 4, 'sea2', 'Море 2')
    expect(r.ok && hasEdge(r.doc, 'fleet', 'sea', 'sea2')).toBe(true)
    expect(r.ok && hasEdge(r.doc, 'army', 'sea', 'sea2')).toBe(false)
  })
})

describe('validateDoc', () => {
  it('вбудовані карти без помилок', () => {
    expect(validateDoc(tiny())).toEqual([])
  })
  it('знаходить ізольовану провінцію, відсутню геометрію й невідомі id', () => {
    const doc = tiny()
    doc.map.provinces.push({ id: 'c', name: 'Ц', type: 'land', supplyCenter: false })
    doc.map.armyEdges.push(['a', 'ghost'])
    const errs = validateDoc(doc).join('\n')
    expect(errs).toContain('не має геометрії')
    expect(errs).toContain('ізольована')
    expect(errs).toContain('невідомої провінції ghost')
  })
})
