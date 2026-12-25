import { describe, expect, it } from 'vitest'
import { provOf, type MapDef } from '../../core'
import europeDef from '../../../maps/europe/map.json'
import europeViewData from '../../../maps/europe/view.json'
import { MAP_LIMITS, checkPlayable, parseMapBundle, type MapBundle } from '../mapCheck'
import type { MapView } from '../maps'
import { parsePath, type Ring } from '../svgPath'
import { buildTracedMap } from './build'
import type { Regions, TracePower, TracedProvince } from './types'

const POWERS: TracePower[] = [
  { id: 'AAA', name: 'Перша', nameEn: 'First', color: '#AA0000' },
  { id: 'BBB', name: 'Друга', color: '#00bb00' }
]
const CHARS = 'abcdefghij'

/** Сітка з літер: кожна літера це блок k×k пікселів, `a` це номер 0 */
function grid(rows: string[], k = 10): Regions {
  const width = rows[0]!.length * k
  const height = rows.length * k
  const labels = new Int32Array(width * height)
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) labels[y * width + x] = CHARS.indexOf(rows[Math.floor(y / k)]![Math.floor(x / k)]!)
  return { width, height, labels, count: Math.max(...labels) + 1 }
}
/** Провінції за замовчуванням; `water` перелічує літери морів */
function provs(n: number, water = '', extra: Record<string, Partial<TracedProvince>> = {}): TracedProvince[] {
  return Array.from({ length: n }, (_, i) => ({
    id: CHARS[i]!, name: `Провінція ${CHARS[i]}`, water: water.includes(CHARS[i]!), supplyCenter: false, ...extra[CHARS[i]!]
  }))
}
const build = (r: Regions, p: TracedProvince[]): MapBundle => buildTracedMap(r, p, POWERS, 'test')
const typeOf = (b: MapBundle, id: string): string => b.map.provinces.find((p) => p.id === id)!.type
const rings = (b: MapBundle, id: string): Ring[] => parsePath(b.view.geometry[id]!.path)!
const points = (b: MapBundle, id: string): Set<string> => new Set(rings(b, id).flat().map((p) => p.join(',')))
const edge = (list: [string, string][], a: string, b: string): boolean => list.some(([x, y]) => (x === a && y === b) || (x === b && y === a))
const ringKey = (r: Ring): string => r.map((p) => p.join(',')).sort().join(';')

describe('типи провінцій', () => {
  const r = grid(['abc', 'abc'])
  it('море, узбережжя й суходіл; море без власника, ТЦК і юніта', () => {
    const b = build(r, provs(3, 'a', { a: { owner: 'AAA', supplyCenter: true, unit: 'fleet' } }))
    expect([typeOf(b, 'a'), typeOf(b, 'b'), typeOf(b, 'c')]).toEqual(['water', 'coast', 'land'])
    expect(b.map.provinces[0]).toEqual({ id: 'a', name: 'Провінція a', type: 'water', supplyCenter: false })
    expect(b.map.startUnits).toEqual([])
  })
  it('дотик морем менш ніж на 3 пікселі не робить узбережжя', () => {
    const b = build(grid(['ab', 'cb'], 2), provs(3, 'a'))
    expect(typeOf(b, 'b')).toBe('land')
    expect(typeOf(b, 'c')).toBe('land')
  })
  it('непрохідна земля нікого не пускає: без берегів, сусідів і проток', () => {
    // b непрохідна між морем a й сушею c; e відділена від неї вузькою протокою
    const strait = grid(['aaaaaa', 'bbbccc', 'bbbccc', 'aaaaaa', 'eeeccc'], 6)
    const labels = strait.labels.map((l) => (l === 4 ? 3 : l))
    const b = build({ ...strait, labels, count: 4 }, provs(4, 'a', { b: { impassable: true } }))
    expect(b.map.provinces[1]).toEqual({ id: 'b', name: 'Провінція b', type: 'land', impassable: true, supplyCenter: false })
    expect([...b.map.armyEdges, ...b.map.fleetEdges].flat().filter((n) => provOf(n) === 'b')).toEqual([])
    expect(edge(b.map.armyEdges, 'c', 'd')).toBe(true)
    expect(checkPlayable(b.map, b.view).map((i) => i.code).filter((c) => c === 'engine' || c === 'isolated')).toEqual([])
  })
  it('держави й назви переносяться, колір малими літерами, порожній nameEn пропущено', () => {
    const b = build(r, provs(3, 'a', { b: { nameEn: 'Bee' }, c: { nameEn: '' } }))
    expect(b.map).toMatchObject({ id: 'test', powers: ['AAA', 'BBB'] })
    expect(b.view.powers).toEqual({ AAA: { name: 'Перша', nameEn: 'First', color: '#aa0000' }, BBB: { name: 'Друга', color: '#00bb00' } })
    expect(b.map.provinces[1]!.nameEn).toBe('Bee')
    expect('nameEn' in b.map.provinces[2]!).toBe(false)
    expect(b.view).toMatchObject({ width: 30, height: 20 })
  })
})

describe('контури', () => {
  const wavy = grid(['aaaaabbbbb', 'aaaabbbbbb', 'aaaaaabbbb', 'aaabbbbbbb', 'aaaaabbbbb', 'cccccccccc', 'cccccccccc'], 7)
  const b = build(wavy, provs(3))
  it('спільна межа має однакові вершини в обох сусідів', () => {
    const [a, other] = [points(b, 'a'), points(b, 'b')]
    const shared = [...a].filter((p) => other.has(p))
    expect(shared.length).toBeGreaterThan(2)
    // жодної «власної» вершини між двома сусідами: всі внутрішні вершини спільні
    for (const p of a) {
      const [x, y] = p.split(',').map(Number) as [number, number]
      if (x > 0 && y > 0 && y < 35) expect(other.has(p)).toBe(true)
    }
  })
  it('стики трьох провінцій і кути полотна лишаються на місці', () => {
    const all = ['a', 'b', 'c'].map((id) => points(b, id))
    expect(all[0]!.has('35,35') && all[1]!.has('35,35') && all[2]!.has('35,35')).toBe(true)
    expect(all[0]!.has('0,0')).toBe(true)
    expect(all[1]!.has('70,0')).toBe(true)
    expect(all[2]!.has('70,49') && all[2]!.has('0,49')).toBe(true)
  })
  it('шаховий кут: обидві діагоналі проходять через одну вершину', () => {
    const d = build(grid(['ab', 'cd']), provs(4))
    for (const id of 'abcd') expect(points(d, id).has('10,10')).toBe(true)
    const x = build(grid(['ab', 'ba']), provs(2))
    expect(points(x, 'a').has('10,10') && points(x, 'b').has('10,10')).toBe(true)
    expect(rings(x, 'a')).toHaveLength(2)
  })
  it('острів у морі: дірка моря збігається з контуром острова', () => {
    const c = build(grid(['aaaaaa', 'aabbaa', 'abbbba', 'aabbaa', 'aaaaaa'], 9), provs(2, 'a'))
    const island = rings(c, 'b')
    expect(island).toHaveLength(1)
    expect(rings(c, 'a').map(ringKey)).toContain(ringKey(island[0]!))
  })
  it('крихітна ділянка не зникає з карти', () => {
    const r = grid(['aaaaa', 'aaaaa'], 6)
    const labels = r.labels.slice()
    labels[3 * 30 + 3] = 1
    const c = build({ ...r, labels, count: 2 }, provs(2))
    expect(rings(c, 'b')[0]!.length).toBeGreaterThanOrEqual(3)
  })
  it('дуже порізана межа вкладається в ліміт довжини шляху', () => {
    const width = 1700
    const height = 400
    const labels = new Int32Array(width * height)
    for (let x = 0; x < width; x++) for (let y = 200 + (Math.floor(x / 4) % 2) * 6; y < height; y++) labels[y * width + x] = 1
    const c = build({ width, height, labels, count: 2 }, provs(2))
    for (const g of Object.values(c.view.geometry)) expect(g.path.length).toBeLessThanOrEqual(MAP_LIMITS.pathLength)
    expect(points(c, 'a').size).toBeGreaterThan(2)
  })
})

describe('сусідство й береги', () => {
  it('армійські й флотські ребра без повторів', () => {
    const b = build(grid(['aaaa', 'bbcc', 'bbcc']), provs(3, 'a'))
    expect(b.map.armyEdges).toEqual([['b', 'c']])
    expect(b.map.fleetEdges).toHaveLength(3)
    expect(edge(b.map.fleetEdges, 'b', 'c') && edge(b.map.fleetEdges, 'b', 'a') && edge(b.map.fleetEdges, 'c', 'a')).toBe(true)
  })
  it('між берегами різних морів флот по суші не ходить', () => {
    const b = build(grid(['aaaaaa', 'ccccee', 'bbbbbb'].map((s) => s.replace(/e/g, 'd'))), provs(4, 'ab'))
    expect(edge(b.map.armyEdges, 'c', 'd')).toBe(true)
    expect(edge(b.map.fleetEdges, 'c', 'd')).toBe(true)
  })
  // c омивається морем a згори і морем b знизу, боки суходільні
  const split = ['aaaaaaa', 'aaaaaaa', 'dcccccd', 'dcccccd', 'dbbbbbd', 'dbbbbbd']
  it('два окремі береги стають двома вузлами', () => {
    const b = build(grid(split, 20), provs(4, 'ab'))
    expect(edge(b.map.fleetEdges, 'c/nc', 'a')).toBe(true)
    expect(edge(b.map.fleetEdges, 'c/sc', 'b')).toBe(true)
    expect(edge(b.map.fleetEdges, 'c/nc', 'b')).toBe(false)
    expect(b.map.fleetEdges.flat()).not.toContain('c')
    expect(parseMapBundle(b).ok).toBe(true)
  })
  it('стартовий флот стає на довший берег, армія в провінцію', () => {
    const r = grid(['aaaaaaa', 'aaaaaaa', 'dcccccd', 'dccbbcd', 'dddbbdd'])
    const b = build(r, provs(4, 'ab', { c: { owner: 'AAA', unit: 'fleet' }, d: { owner: 'BBB', unit: 'army' } }))
    expect(b.map.startUnits).toEqual([{ owner: 'AAA', type: 'fleet', at: 'c/nc' }, { owner: 'BBB', type: 'army', at: 'd' }])
  })
  it('юніт без власника й флот без моря не з’являються', () => {
    const b = build(grid(['aabb']), provs(2, '', { a: { unit: 'army' }, b: { owner: 'AAA', unit: 'fleet' } }))
    expect(b.map.startUnits).toEqual([])
  })
  it('острів тієї самої провінції в тому ж морі не ділить берег', () => {
    const b = build(grid(['aaaaaaa', 'abbabaa', 'abbaaaa', 'aaaaaaa']), provs(2, 'a'))
    expect(b.map.fleetEdges).toEqual([['b', 'a']])
  })
  it('острів в іншому морі дає окремий берег', () => {
    const r = grid(['aaaacccc', 'abbacbbc', 'abbacbbc', 'aaaacccc'])
    const b = build(r, provs(3, 'ac'))
    const nodes = b.map.fleetEdges.map(([x]) => x).filter((n) => provOf(n) === 'b')
    expect(new Set(nodes).size).toBe(2)
  })
  it('вузька протока дає армійське ребро, широка ні', () => {
    const narrow = build(grid(['bbbbbaccccc', 'bbbbbaccccc'].flatMap((s) => [s, s]), 5), provs(3, 'a'))
    expect(edge(narrow.map.armyEdges, 'b', 'c')).toBe(true)
    expect(edge(narrow.map.fleetEdges, 'b', 'c')).toBe(false)
    const wide = build(grid(['bbbbbaacccc', 'bbbbbaacccc'].flatMap((s) => [s, s]), 5), provs(3, 'a'))
    expect(edge(wide.map.armyEdges, 'b', 'c')).toBe(false)
  })
})

describe('підписи й точки', () => {
  const r = grid(['aaaaaaaa', 'abbbbbba', 'abccccba', 'abbbbbba', 'aaaaaaaa'], 20)
  const b = build(r, provs(3, 'a'))
  it('юніт, ТЦК і підпис лежать у своїй провінції', () => {
    for (const [i, id] of ['a', 'b', 'c'].entries()) {
      const g = b.view.geometry[id]!
      for (const [x, y] of [g.unit, g.sc, g.label]) expect(r.labels[y * r.width + x]).toBe(i)
      expect(g.fs).toBeGreaterThan(3)
      expect(g.tl).toBeGreaterThan(0)
    }
  })
  it('детерміновано й без змін входу', () => {
    const input = provs(3, 'a')
    const copy = structuredClone(input)
    const labels = r.labels.slice()
    expect(build(r, input)).toEqual(build(r, input))
    expect(input).toEqual(copy)
    expect(r.labels).toEqual(labels)
  })
})

const DEF = europeDef as unknown as MapDef
const VIEW = europeViewData as unknown as MapView

/** Заливка контурів за рядками (парне-непарне, тож дірки лишаються) */
function fill(labels: Int32Array, width: number, height: number, shape: Ring[], label: number): void {
  for (let y = 0; y < height; y++) {
    const cy = y + 0.5
    const xs: number[] = []
    for (const ring of shape) {
      for (let i = 0; i < ring.length; i++) {
        const [ax, ay] = ring[i]!
        const [bx, by] = ring[(i + 1) % ring.length]!
        if ((ay <= cy) !== (by <= cy)) xs.push(ax + ((cy - ay) / (by - ay)) * (bx - ax))
      }
    }
    xs.sort((a, b) => a - b)
    for (let k = 0; k + 1 < xs.length; k += 2)
      for (let x = Math.max(0, Math.ceil(xs[k]! - 0.5)); x < Math.min(width, xs[k + 1]! - 0.5); x++) labels[y * width + x] = label
  }
}

function rasterEurope(): Regions {
  const { width, height } = VIEW
  const labels = new Int32Array(width * height).fill(-1)
  const order = DEF.provinces.map((p, i) => [p, i] as const).sort(([a], [b]) => Number(b.type === 'water') - Number(a.type === 'water'))
  for (const [p, i] of order) fill(labels, width, height, parsePath(VIEW.geometry[p.id]!.path)!, i)
  const queue = [...labels.keys()].filter((i) => labels[i]! >= 0)
  for (let q = 0; q < queue.length; q++) {
    const i = queue[q]!
    const x = i % width
    for (const j of [x > 0 ? i - 1 : -1, x < width - 1 ? i + 1 : -1, i - width, i + width]) {
      if (j < 0 || j >= labels.length || labels[j]! >= 0) continue
      labels[j] = labels[i]!
      queue.push(j)
    }
  }
  return { width, height, labels, count: DEF.provinces.length }
}

const wholePairs = (list: [string, string][]): Set<string> => new Set(list.map(([a, b]) => [provOf(a), provOf(b)].sort().join('-')))
const minus = (a: Set<string>, b: Set<string>): string[] => [...a].filter((x) => !b.has(x)).sort()

describe('коло: растр Європи назад у карту', () => {
  const regions = rasterEurope()
  const traced: TracedProvince[] = DEF.provinces.map((p) => ({
    id: p.id,
    name: p.name,
    ...(p.nameEn ? { nameEn: p.nameEn } : {}),
    water: p.type === 'water',
    supplyCenter: p.supplyCenter,
    ...(p.initialOwner ? { owner: p.initialOwner } : {}),
    ...(DEF.startUnits.find((u) => provOf(u.at) === p.id) ? { unit: DEF.startUnits.find((u) => provOf(u.at) === p.id)!.type } : {})
  }))
  const powers = DEF.powers.map((id) => ({ id, ...VIEW.powers[id]! }))
  const started = performance.now()
  const bundle = buildTracedMap(regions, traced, powers, 'europe')
  const ms = performance.now() - started

  it('проходить розбір і перевірку гри за прийнятний час', () => {
    const parsed = parseMapBundle(bundle)
    expect(parsed.ok ? null : parsed.issue).toBeNull()
    expect(checkPlayable(bundle.map, bundle.view)).toEqual([])
    expect(ms).toBeLessThan(4000)
  })
  it('типи провінцій і стартові юніти збігаються', () => {
    const diff = DEF.provinces.filter((p, i) => bundle.map.provinces[i]!.type !== p.type).map((p) => p.id)
    expect(diff.length, `інший тип: ${diff.join(', ')}`).toBeLessThanOrEqual(2)
    expect(bundle.map.startUnits.map((u) => `${u.owner} ${u.type} ${provOf(u.at)}`).sort()).toEqual(DEF.startUnits.map((u) => `${u.owner} ${u.type} ${provOf(u.at)}`).sort())
  })
  it.each([['armyEdges'], ['fleetEdges']] as const)('сусідство %s майже збігається', (key) => {
    const want = wholePairs(DEF[key])
    const got = wholePairs(bundle.map[key])
    const missing = minus(want, got)
    const extra = minus(got, want)
    expect(missing.length, `бракує ${missing.join(', ')}`).toBeLessThanOrEqual(want.size * 0.05)
    expect(extra.length, `зайві ${extra.join(', ')}`).toBeLessThanOrEqual(want.size * 0.08)
  })
})
