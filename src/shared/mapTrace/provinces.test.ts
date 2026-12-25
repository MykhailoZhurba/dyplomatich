import { describe, expect, it } from 'vitest'
import { tracedProvinces } from './provinces'
import { regionsOf } from './regions'
import type { Mark, Stroke, TraceDoc } from './types'
import { rasterWalls } from './walls'

const fallback = (n: number, water: boolean) => ({ name: `${water ? 'Море' : 'Земля'} ${n}` })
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
