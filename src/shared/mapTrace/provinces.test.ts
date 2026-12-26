import { describe, expect, it } from 'vitest'
import { joinBlocked, tracedProvinces } from './provinces'
import { regionsOf } from './regions'
import type { Kind, Mark, Stroke, TraceDoc } from './types'
import { rasterWalls } from './walls'

const NAMES = { land: 'Земля', sea: 'Море', blocked: 'Гори' }
const fallback = (n: number, kind: Kind) => ({ name: `${NAMES[kind]} ${n}` })
const line = (x: number): Stroke => ({ kind: 'wall', pts: [[x, 0], [x, 39]], width: 3 })
const doc = (marks: Mark[], strokes: Stroke[] = [line(40), line(80)]): TraceDoc => ({
  v: 1, width: 120, height: 40, sensitivity: null, minArea: 60, strokes, marks, joins: [],
  powers: [{ id: 'A', name: 'Альфа', color: '#f00' }]
})
const build = (d: TraceDoc) => tracedProvinces(regionsOf(rasterWalls(d, null), d.width, d.height), d, fallback)

describe('провінції з обведення', () => {
  it('дає окремі номери суходолу й морю в порядку ділянок', () => {
    const out = build(doc([{ at: [60, 20], water: true }]))
    expect(out.map((p) => p.id)).toEqual(['p1', 's1', 'p2'])
    expect(out.map((p) => p.name)).toEqual(['Земля 1', 'Море 1', 'Земля 2'])
    expect(out[0]).toEqual({ id: 'p1', name: 'Земля 1', water: false, supplyCenter: false })
  })
  it('зливає позначки однієї ділянки по полях, пізніша перемагає', () => {
    const out = build(doc([
      { at: [10, 10], owner: 'A', name: 'Київ', nameEn: 'Kyiv' },
      { at: [20, 20], supplyCenter: true, unit: 'army', name: 'Львів' }
    ]))
    expect(out[0]).toEqual({ id: 'p1', name: 'Львів', nameEn: 'Kyiv', water: false, owner: 'A', supplyCenter: true, unit: 'army' })
  })
  it('прибирає в моря власника, ТЦК і юніта', () => {
    const out = build(doc([{ at: [10, 10], owner: 'A', supplyCenter: true, unit: 'fleet', water: true }]))
    expect(out[0]).toEqual({ id: 's1', name: 'Море 1', water: true, supplyCenter: false })
  })
  it('непрохідна земля без власника, ТЦК і юніта, з окремими номерами', () => {
    const out = build(doc([{ at: [10, 10], owner: 'A', supplyCenter: true, unit: 'army', impassable: true }]))
    expect(out[0]).toEqual({ id: 'x1', name: 'Гори 1', water: false, impassable: true, supplyCenter: false })
    expect(out.map((p) => p.id)).toEqual(['x1', 'p1', 'p2'])
  })
  it('море важливіше за непрохідну землю', () => {
    const out = build(doc([{ at: [10, 10], impassable: true }, { at: [20, 20], water: true }]))
    expect(out[0]).toEqual({ id: 's1', name: 'Море 1', water: true, supplyCenter: false })
  })
  it('ігнорує невідомого власника разом з його юнітом', () => {
    const out = build(doc([{ at: [10, 10], owner: 'ZZ', unit: 'army' }]))
    expect(out[0]?.owner).toBeUndefined()
    expect(out[0]?.unit).toBeUndefined()
  })
  it('позначки переживають зміну меж', () => {
    const marks: Mark[] = [{ at: [100, 20], owner: 'A', name: 'Крим' }]
    expect(build(doc(marks))[2]?.name).toBe('Крим')
    const merged = build(doc(marks, [line(40)]))
    expect(merged).toHaveLength(2)
    expect(merged[1]).toMatchObject({ name: 'Крим', owner: 'A' })
  })
})

describe('злиття непрохідної землі', () => {
  // чотири смуги по 40 пікселів
  const strips = (marks: Mark[]) => {
    const d = { ...doc(marks, [line(40), line(80), line(120)]), width: 160 }
    const regions = regionsOf(rasterWalls(d, null), d.width, d.height)
    const same = (n: number, kind: Kind) => (kind === 'blocked' ? { name: 'Поза грою' } : fallback(n, kind))
    return { regions, provinces: tracedProvinces(regions, d, same) }
  }
  const at = (labels: Int32Array, x: number) => labels[20 * 160 + x]!

  it('ділянки з однаковою назвою стають однією провінцією, решта лишається', () => {
    const { regions, provinces } = strips([{ at: [20, 20], impassable: true }, { at: [100, 20], impassable: true }, { at: [140, 20], impassable: true, name: 'Швейцарія' }])
    const r = joinBlocked(regions, provinces)
    expect(r.provinces.map((p) => p.name)).toEqual(['Поза грою', 'Земля 1', 'Швейцарія'])
    expect(r.regions.count).toBe(3)
    expect([20, 60, 100, 140].map((x) => at(r.regions.labels, x))).toEqual([0, 1, 0, 2])
  })
  it('без непрохідної землі нічого не міняє', () => {
    const { regions, provinces } = strips([{ at: [20, 20], name: 'Земля 2' }])
    expect(joinBlocked(regions, provinces)).toEqual({ regions, provinces })
  })
})
