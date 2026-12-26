import { describe, expect, it } from 'vitest'
import { MAPS } from '../mapData'
import { bundledDoc } from './bundledMaps'
import { hasEdge, mergeProvinces, moveVertex, neighborsOf, setGeometry, setProvince, setStartUnit, splitProvince, startUnitKind, toggleEdge, validateDoc, type EditorDoc } from './mapEdit'
import { historyReducer, initHistory } from './history'
import { parsePath, ringArea, serializePath } from './path'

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
  it('обидві половини непрохідної землі лишаються непрохідними й без сусідів', () => {
    const doc = bigDoc()
    doc.map.provinces = doc.map.provinces.map((p) => (p.id === 'a' ? { ...p, type: 'land', supplyCenter: false, initialOwner: undefined, impassable: true } : p))
    doc.map.armyEdges = []
    doc.map.fleetEdges = []
    const r = splitProvince(doc, 'a', 0, 1, 4, 'a2', 'А-2')
    if (!r.ok) throw new Error(r.error)
    expect(r.doc.map.provinces.find((p) => p.id === 'a2')).toMatchObject({ impassable: true })
    expect(hasEdge(r.doc, 'army', 'a', 'a2')).toBe(false)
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

describe('злиття', () => {
  // c праворуч від b; b-sea як спільна для a і b сусідка (море під обома)
  function withC(): EditorDoc {
    const d = tiny()
    return {
      map: {
        ...d.map,
        provinces: [...d.map.provinces, { id: 'c', name: 'В', type: 'land', supplyCenter: false }],
        armyEdges: [['a', 'b'], ['b', 'c'], ['a', 'c']],
        fleetEdges: [['a', 'sea'], ['b', 'sea']]
      },
      view: { ...d.view, geometry: { ...d.view.geometry, c: geo(sq(20, 0, 30, 10)) } }
    }
  }
  const must = (r: ReturnType<typeof mergeProvinces>) => {
    if (!r.ok) throw new Error(r.error)
    return r.doc
  }

  it('два сусідні квадрати стають одним прямокутником', () => {
    const doc = must(mergeProvinces(withC(), 'a', 'b'))
    const rings = parsePath(doc.view.geometry['a']!.path)!
    expect(rings).toHaveLength(1)
    expect(rings[0]).toHaveLength(6) // кінці колишньої межі лишаються: на них можуть сходитись інші провінції
    expect(Math.abs(ringArea(rings[0]!))).toBe(200)
    expect(rings[0]).toEqual(expect.arrayContaining([[0, 0], [20, 0], [20, 10], [0, 10], [10, 0], [10, 10]]))
    expect(doc.view.geometry['b']).toBeUndefined()
    expect(doc.map.provinces.map((p) => p.id)).toEqual(['a', 'sea', 'c'])
  })
  it('ребра переходять до keepId без дублів і петель', () => {
    const doc = must(mergeProvinces(withC(), 'a', 'b'))
    expect(doc.map.armyEdges).toEqual([['a', 'c']])
    expect(doc.map.fleetEdges).toEqual([['a', 'sea']])
  })
  it('провінція без спільної межі (острів) приєднується окремим підшляхом', () => {
    const doc = must(mergeProvinces(withC(), 'a', 'c'))
    expect(parsePath(doc.view.geometry['a']!.path)).toEqual([...parsePath(sq(0, 0, 10, 10))!, ...parsePath(sq(20, 0, 30, 10))!])
    expect(doc.map.armyEdges).toEqual([['a', 'b']])
  })
  it('зшиває межу, вершини якої в сусідів трохи не збігаються', () => {
    // як у карті Європи: кожен контур спрощувався окремо, тож спільна межа збігається з точністю до ~1 пікселя
    const d = withC()
    d.view.geometry['a'] = geo('M0 0L10 0L11 5L10 10L0 10Z')
    d.view.geometry['b'] = geo('M10 0L20 0L20 10L10 10L10 6L10 1Z')
    const doc = must(mergeProvinces(d, 'a', 'b'))
    const rings = parsePath(doc.view.geometry['a']!.path)!
    expect(rings).toHaveLength(1)
    expect(Math.abs(ringArea(rings[0]!))).toBeCloseTo(200, -1)
  })
  it('ЦС переходить разом із власником, якщо в залишеній провінції ЦС немає', () => {
    const d = withC()
    d.view.geometry['a'] = { ...d.view.geometry['a']!, sc: [3, 3] }
    const doc = must(mergeProvinces(d, 'b', 'a'))
    expect(doc.map.provinces.find((p) => p.id === 'b')).toMatchObject({ supplyCenter: true, initialOwner: 'P', type: 'coast' })
    expect(doc.view.geometry['b']!.sc).toEqual([3, 3])
  })
  it('відмовляє, якщо ЦС є в обох провінціях', () => {
    const d = setProvince(withC(), 'b', { supplyCenter: true })
    expect(mergeProvinces(d, 'a', 'b')).toMatchObject({ ok: false, error: 'В обох провінціях є ТЦК: в одній провінції може бути лише один ТЦК' })
  })
  it('відмовляє для суходолу з морем', () => {
    const r = mergeProvinces(withC(), 'b', 'sea')
    expect(r).toMatchObject({ ok: false, error: 'Море можна злити лише з морем' })
  })
  it('межа зі сходинкою зшивається цілком', () => {
    const d = withC()
    d.view.geometry['a'] = geo('M0 0L10 0L10 3L12 3L12 7L10 7L10 10L0 10Z')
    d.view.geometry['b'] = geo('M10 0L20 0L20 10L10 10L10 7L12 7L12 3L10 3Z')
    const doc = must(mergeProvinces(d, 'a', 'b'))
    const rings = parsePath(doc.view.geometry['a']!.path)!
    expect(rings).toHaveLength(1)
    expect(Math.abs(ringArea(rings[0]!))).toBe(200)
  })
  it('стартовий юніт переходить до keepId; два юніти блокують злиття', () => {
    const d = setProvince(withC(), 'b', { initialOwner: 'P' })
    const withUnit = setStartUnit(setStartUnit(d, 'a', 'none'), 'b', 'army')
    const doc = must(mergeProvinces(withUnit, 'a', 'b'))
    expect(doc.map.startUnits).toEqual([{ owner: 'P', type: 'army', at: 'a' }])
    const both = setStartUnit(withUnit, 'a', 'army')
    expect(mergeProvinces(both, 'a', 'b').ok).toBe(false)
  })
  it('суходіл із узбережжям дає узбережжя', () => {
    const d = setProvince(withC(), 'a', { supplyCenter: false })
    expect(must(mergeProvinces(d, 'b', 'a')).map.provinces.find((p) => p.id === 'b')!.type).toBe('coast')
  })
  it('на реальній карті зливаються всі сусіди (крім пар із двома ЦС), площа зберігається', () => {
    const before = bundledDoc('europe')
    const area = (path: string) => parsePath(path)!.reduce((sum, r) => sum + Math.abs(ringArea(r)), 0)
    const kind = (id: string) => before.map.provinces.find((p) => p.id === id)!
    const seen = new Set<string>()
    const failed: string[] = []
    for (const e of [...before.map.armyEdges, ...before.map.fleetEdges]) {
      const [a, b] = e.map((n) => n.split('/')[0]!) as [string, string]
      if (seen.has(`${a}|${b}`) || (kind(a).type === 'water') !== (kind(b).type === 'water') || (kind(a).supplyCenter && kind(b).supplyCenter)) continue
      seen.add(`${a}|${b}`)
      const r = mergeProvinces(before, a, b)
      if (!r.ok) {
        if (!r.error.includes('розділені береги')) failed.push(`${a}+${b}: ${r.error}`)
        continue
      }
      const ratio = area(r.doc.view.geometry[a]!.path) / (area(before.view.geometry[a]!.path) + area(before.view.geometry[b]!.path))
      if (ratio < 0.98 || ratio > 1.02) failed.push(`${a}+${b}: площа ×${ratio.toFixed(3)}`)
      const errs = validateDoc(r.doc)
      if (errs.length) failed.push(`${a}+${b}: ${errs.join('; ')}`)
    }
    expect(seen.size).toBeGreaterThan(100)
    expect(failed).toEqual([])
  })
  it('скасування одним кроком повертає обидві провінції', () => {
    const before = withC()
    let h = initHistory(before)
    h = historyReducer(h, { type: 'set', doc: must(mergeProvinces(before, 'a', 'b')) })
    h = historyReducer(h, { type: 'undo' })
    expect(h.present).toBe(before)
    expect(h.present.view.geometry['b']).toBeDefined()
    expect(h.present.map.provinces.some((p) => p.id === 'b')).toBe(true)
  })
})
