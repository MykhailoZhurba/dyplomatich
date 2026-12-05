import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { formatBundle, formatMapJson, formatViewJson, parseBundle } from './docIO'
import { validateDoc } from './mapEdit'

const read = (f: string) => readFileSync(`maps/europe/${f}`, 'utf8')

describe('docIO', () => {
  it('експорт точно відтворює maps/europe/map.json і view.json', () => {
    const doc = { map: JSON.parse(read('map.json')), view: JSON.parse(read('view.json')) }
    expect(formatMapJson(doc.map)).toBe(read('map.json'))
    expect(formatViewJson(doc.view)).toBe(read('view.json'))
  })
  it('файл-пакет читається назад, а карта Європи проходить перевірку', () => {
    const doc = { map: JSON.parse(read('map.json')), view: JSON.parse(read('view.json')) }
    const r = parseBundle(formatBundle(doc))
    expect(r.ok).toBe(true)
    if (r.ok) expect(validateDoc(r.doc)).toEqual([])
  })
  it.each([
    ['не JSON', 'oops'],
    ['масив', '[]'],
    ['без view', '{"map":{}}'],
    ['тип провінції', JSON.stringify({ map: { id: 'x', powers: [], provinces: [{ id: 'a', name: 'A', type: 'sky', supplyCenter: false }], armyEdges: [], fleetEdges: [], startUnits: [] }, view: {} })]
  ])('відхиляє некоректний файл: %s', (_n, text) => {
    expect(parseBundle(text).ok).toBe(false)
  })
  it('відхиляє колір, який не є кольором', () => {
    const doc = { map: JSON.parse(read('map.json')), view: JSON.parse(read('view.json')) }
    doc.view.powers.GBR.color = 'red;}</style>'
    expect(parseBundle(formatBundle(doc)).ok).toBe(false)
  })
})
