import { describe, expect, it } from 'vitest'
import type { MapDef } from '../core'
import { MAP_LIMITS, checkPlayable, checkTitle, parseMapBundle, parseMapBundleText } from './mapCheck'
import { MAPS, type MapView } from './maps'
import demoDef from '../../maps/demo/map.json'
import europeDef from '../../maps/europe/map.json'

const DEFS: Record<string, MapDef> = { demo: demoDef as unknown as MapDef, europe: europeDef as unknown as MapDef }
const fresh = (id = 'demo'): { map: MapDef; view: MapView } => structuredClone({ map: DEFS[id]!, view: MAPS[id]!.view })
const codes = (d: { map: MapDef; view: MapView }): string[] => checkPlayable(d.map, d.view).map((i) => i.code)
const parseCode = (raw: unknown): string | undefined => {
  const r = parseMapBundle(raw)
  return r.ok ? undefined : r.issue.code
}

describe('вбудовані карти', () => {
  it('Європа проходить розбір, ліміти й перевірку гри', () => {
    const d = fresh('europe')
    expect(parseMapBundle(d).ok).toBe(true)
    expect(checkPlayable(d.map, d.view)).toEqual([])
  })
  it('демо проходить розбір, ліміти й перевірку', () => {
    const d = fresh('demo')
    expect(parseMapBundle(d).ok).toBe(true)
    expect(checkPlayable(d.map, d.view)).toEqual([])
  })
})

describe('форма файлу', () => {
  it.each([
    ['не об’єкт', [], 'badShape'],
    ['без map', { view: {} }, 'noMap'],
    ['без view', { map: fresh().map }, 'noView']
  ])('%s', (_n, raw, code) => expect(parseCode(raw)).toBe(code))
  it('некоректний JSON і завеликий текст', () => {
    expect(parseMapBundleText('oops')).toMatchObject({ ok: false, issue: { code: 'badJson' } })
    expect(parseMapBundleText(' '.repeat(MAP_LIMITS.jsonLength + 1))).toMatchObject({ ok: false, issue: { code: 'tooBig' } })
  })
})

describe('ліміти чужої карти', () => {
  it('забагато провінцій', () => {
    const d = fresh()
    d.map.provinces = Array.from({ length: MAP_LIMITS.provinces + 1 }, (_, i) => ({ id: `p${i}`, name: 'P', type: 'land' as const, supplyCenter: false }))
    expect(parseCode(d)).toBe('tooManyProvinces')
  })
  it('держав менше або більше, ніж можна', () => {
    const one = fresh()
    one.map.powers = ['P']
    expect(parseCode(one)).toBe('powersCount')
    const many = fresh()
    many.map.powers = Array.from({ length: MAP_LIMITS.powersMax + 1 }, (_, i) => `P${i}`)
    expect(parseCode(many)).toBe('powersCount')
  })
  it('забагато ребер', () => {
    const d = fresh()
    d.map.armyEdges = Array.from({ length: MAP_LIMITS.edges + 1 }, () => ['a', 'b'] as [string, string])
    expect(parseCode(d)).toBe('tooManyEdges')
  })
  it('задовгий шлях', () => {
    const d = fresh()
    const id = Object.keys(d.view.geometry)[0]!
    d.view.geometry[id]!.path = `M0 0${'L1 1'.repeat(MAP_LIMITS.pathLength)}Z`
    expect(parseCode(d)).toBe('pathTooLong')
  })
  it.each(['M0 0 L5 5 <script>', 'url(#x)', 'M0 0L5 5 onload=x'])('шлях із чужими символами відхиляється: %s', (path) => {
    const d = fresh()
    d.view.geometry[Object.keys(d.view.geometry)[0]!]!.path = path
    expect(parseCode(d)).toBe('badPath')
  })
  it('колір лише #rrggbb', () => {
    for (const color of ['red', '#fff', '#12345678', 'red;}</style>']) {
      const d = fresh()
      d.view.powers[d.map.powers[0]!]!.color = color
      expect(parseCode(d)).toBe('badColor')
    }
  })
  it('id провінції і держави', () => {
    for (const id of ['A', 'a b', 'x'.repeat(33), '__proto__', 'a/nc']) {
      const d = fresh()
      d.map.provinces[0]!.id = id
      expect(parseCode(d)).toBe('badId')
    }
    const p = fresh()
    p.map.powers[0] = 'bad id'
    expect(parseCode(p)).toBe('badId')
  })
  it('назви до 40 символів', () => {
    const d = fresh()
    d.map.provinces[0]!.name = 'я'.repeat(41)
    expect(parseCode(d)).toBe('nameTooLong')
    const e = fresh()
    e.view.powers[e.map.powers[0]!]!.nameEn = 'x'.repeat(41)
    expect(parseCode(e)).toBe('nameTooLong')
  })
  it('назви берегів: суфікс має бути в флотських ребрах, довжина й банворди', () => {
    const ok = fresh('europe')
    ok.map.provinces.find((p) => p.id === 'petersburg')!.coastNames = { wc: { name: 'Балтійський берег', nameEn: 'Baltic Coast' } }
    expect(parseMapBundle(ok).ok).toBe(true)
    const noNode = structuredClone(ok)
    noNode.map.provinces.find((p) => p.id === 'petersburg')!.coastNames = { zz: { name: 'Берег' } }
    expect(parseCode(noNode)).toBe('badCoastName')
    const long = structuredClone(ok)
    long.map.provinces.find((p) => p.id === 'petersburg')!.coastNames = { wc: { name: 'я'.repeat(41) } }
    expect(parseCode(long)).toBe('nameTooLong')
    const bad = structuredClone(ok)
    bad.map.provinces.find((p) => p.id === 'petersburg')!.coastNames = { wc: { name: 'nigga' } }
    expect(parseCode(bad)).toBe('badCoastName')
    const shape = structuredClone(ok)
    ;(shape.map.provinces.find((p) => p.id === 'petersburg')! as unknown as { coastNames: unknown }).coastNames = { wc: 5 }
    expect(parseCode(shape)).toBe('mapProvinces')
  })
  it('розміри полотна 100–10000', () => {
    for (const [width, height] of [[99, 500], [500, 10_001]] as const) {
      const d = fresh()
      d.view = { ...d.view, width, height }
      expect(parseCode(d)).toBe('viewSize')
    }
  })
  it('назва карти: до 60 символів і без заборонених слів', () => {
    expect(checkTitle('  Моя карта ')).toEqual({ ok: true, title: 'Моя карта' })
    expect(checkTitle('')).toEqual({ ok: true })
    expect(checkTitle(undefined)).toEqual({ ok: true })
    expect(checkTitle('я'.repeat(61)).ok).toBe(false)
    expect(checkTitle('nigga').ok).toBe(false)
    expect(parseCode({ ...fresh(), title: 'я'.repeat(61) })).toBe('badTitle')
  })
})

describe('перевірка придатності до гри', () => {
  it('дубль id', () => {
    const d = fresh()
    d.map.provinces.push({ ...d.map.provinces[0]! })
    expect(codes(d)).toContain('dupId')
  })
  it('провінція без геометрії і зайва геометрія', () => {
    const d = fresh()
    delete d.view.geometry[d.map.provinces[0]!.id]
    d.view.geometry['ghost'] = { ...Object.values(d.view.geometry)[0]! }
    expect(codes(d)).toEqual(expect.arrayContaining(['noGeometry', 'orphanGeometry']))
  })
  it('ребро до невідомої провінції й ізольована провінція', () => {
    const d = fresh()
    d.map.armyEdges.push([d.map.provinces[0]!.id, 'ghost'])
    d.map.provinces.push({ id: 'lonely', name: 'Л', type: 'land', supplyCenter: false })
    d.view.geometry['lonely'] = { ...Object.values(d.view.geometry)[0]! }
    expect(codes(d)).toEqual(expect.arrayContaining(['unknownEdge', 'isolated']))
  })
  it('юніт не того типу, на землі чужої держави, двічі в провінції', () => {
    const d = fresh()
    const home = d.map.startUnits[0]!
    d.map.startUnits.push({ ...home }) // дубль
    expect(codes(d)).toContain('startDup')
    const away = fresh()
    const first = away.map.startUnits[0]!
    const foreign = away.map.provinces.find((p) => p.type === 'land' && p.initialOwner && p.initialOwner !== first.owner && !away.map.startUnits.some((u) => u.at === p.id))!
    away.map.startUnits[0] = { ...first, type: 'army', at: foreign.id }
    expect(codes(away)).toContain('startNotHome')
    const bad = fresh()
    const sea = bad.map.provinces.find((p) => p.type === 'water')!
    bad.map.startUnits[0] = { ...bad.map.startUnits[0]!, type: 'army', at: sea.id }
    expect(codes(bad)).toContain('badStartUnit')
  })
  it('у держави немає рідного ТЦК чи стартового юніта', () => {
    const noUnit = fresh()
    const power = noUnit.map.startUnits[0]!.owner
    noUnit.map.startUnits = noUnit.map.startUnits.filter((u) => u.owner !== power)
    expect(codes(noUnit)).toContain('noStartUnit')
    const noHome = fresh()
    noHome.map.provinces = noHome.map.provinces.map((p) => (p.initialOwner === power ? { ...p, supplyCenter: false } : p))
    expect(codes(noHome)).toContain('noHomeCenter')
  })
  it('у держави немає запису в view.powers', () => {
    const d = fresh()
    delete d.view.powers[d.map.powers[0]!]
    expect(codes(d)).toContain('noPowerLook')
  })
  it('берег лише в прибережної провінції', () => {
    const d = fresh()
    const land = d.map.provinces.find((p) => p.type === 'land')!
    const sea = d.map.provinces.find((p) => p.type === 'water')!
    d.map.fleetEdges.push([`${land.id}/nc`, sea.id])
    expect(codes(d)).toContain('badShore')
  })
  it('помилки рушія повертаються з кодом engine', () => {
    const d = fresh()
    d.map.provinces[0] = { ...d.map.provinces[0]!, initialOwner: 'NOBODY' }
    expect(checkPlayable(d.map, d.view).some((i) => i.code === 'engine')).toBe(true)
  })
})
