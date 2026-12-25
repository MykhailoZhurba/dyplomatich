import { describe, expect, it } from 'vitest'
import { regionAt, regionsOf } from '../../../shared/mapTrace/regions'
import { tracedProvinces } from '../../../shared/mapTrace/provinces'
import { rasterWalls } from '../../../shared/mapTrace/walls'
import type { Pt, Regions, TraceDoc } from '../../../shared/mapTrace/types'
import { finishTrace } from './finish'
import { addPower, applyBrush, fallbackName, markRegion, newTraceDoc, paintRegions, removePower, setPower, type Brush } from './traceState'

const LEFT: Pt = [50, 100]
const MID: Pt = [150, 100]
const RIGHT: Pt = [250, 100]

/** Три смуги зліва направо */
const stripes = (): TraceDoc => ({
  ...newTraceDoc(300, 200),
  strokes: [100, 200].map((x) => ({ kind: 'wall', width: 3, pts: [[x, 0], [x, 199]] as Pt[] }))
})
const regionsFor = (doc: TraceDoc) => regionsOf(rasterWalls(doc, null), doc.width, doc.height)
const paint = (doc: TraceDoc, at: Pt, brush: Brush, coastal = true) => {
  const regions = regionsFor(doc)
  return applyBrush(doc, regions, tracedProvinces(regions, doc, fallbackName), at, brush, () => coastal)
}
const provinceAt = (doc: TraceDoc, at: Pt) => {
  const regions = regionsFor(doc)
  return tracedProvinces(regions, doc, fallbackName)[regionAt(regions, at)]!
}

describe('нова чернетка', () => {
  it('має дві держави з різними кольорами й назвами обома мовами', () => {
    const { powers } = newTraceDoc(300, 200)
    expect(powers.map((p) => [p.id, p.name, p.nameEn])).toEqual([['P1', 'Держава 1', 'Power 1'], ['P2', 'Держава 2', 'Power 2']])
    expect(powers[0]!.color).not.toBe(powers[1]!.color)
  })

  it('додає не більше 12 держав і не лишає менше двох', () => {
    let doc = newTraceDoc(300, 200)
    for (let i = 0; i < 20; i++) doc = addPower(doc)
    expect(doc.powers).toHaveLength(12)
    expect(removePower(newTraceDoc(300, 200), 'P1').powers).toHaveLength(2)
  })

  it('перейменована держава втрачає стару англійську назву', () => {
    expect(setPower(newTraceDoc(300, 200), 'P1', { name: 'Гуцули' }).powers[0]).not.toHaveProperty('nameEn')
  })

  it('видалення держави робить її землі нейтральними без юнітів', () => {
    let doc = addPower(stripes())
    doc = paint(doc, LEFT, { power: 'P3' }).doc
    doc = paint(doc, LEFT, 'sc').doc
    doc = paint(doc, LEFT, 'army').doc
    const p = provinceAt(removePower(doc, 'P3'), LEFT)
    expect(p).toMatchObject({ supplyCenter: true })
    expect(p.owner).toBeUndefined()
    expect(p.unit).toBeUndefined()
  })
})

describe('позначки ділянок', () => {
  it('одна позначка на ділянку, точка найпершої лишається', () => {
    const doc = { ...stripes(), marks: [{ at: [10, 10] as Pt, owner: 'P1' }, { at: [90, 190] as Pt, supplyCenter: true }] }
    const next = markRegion(doc, regionsFor(doc), LEFT, { name: 'Захід' })
    expect(next.marks).toEqual([{ at: [10, 10], owner: 'P1', supplyCenter: true, name: 'Захід' }])
  })

  it('нова позначка стає далеко від меж', () => {
    const doc = stripes()
    const [x, y] = markRegion(doc, regionsFor(doc), [98, 3], { water: true }).marks[0]!.at
    expect(Math.min(x, 100 - x, y, 200 - y)).toBeGreaterThan(30)
  })

  it('порожня позначка зникає', () => {
    const doc = stripes()
    const named = markRegion(doc, regionsFor(doc), LEFT, { name: 'Захід' })
    expect(markRegion(named, regionsFor(named), LEFT, { name: '' }).marks).toEqual([])
  })

  it('позначка переживає зміну меж', () => {
    const doc = paint(stripes(), LEFT, { power: 'P1' }).doc
    const redrawn: TraceDoc = { ...doc, strokes: [...doc.strokes, { kind: 'wall', width: 3, pts: [[0, 20], [99, 20]] }] }
    expect(provinceAt(redrawn, [50, 150]).owner).toBe('P1')
  })
})

describe('пензлі', () => {
  it('море забирає власника, ТЦК і юніт, а другий клік повертає сушу', () => {
    let doc = paint(stripes(), LEFT, { power: 'P1' }).doc
    doc = paint(doc, LEFT, 'sc').doc
    doc = paint(doc, LEFT, 'sea').doc
    expect(provinceAt(doc, LEFT)).toMatchObject({ water: true, supplyCenter: false })
    doc = paint(doc, LEFT, 'sea').doc
    expect(provinceAt(doc, LEFT)).toMatchObject({ water: false })
    expect(provinceAt(doc, LEFT).owner).toBeUndefined()
  })

  it('ТЦК і юніти перемикаються', () => {
    let doc = paint(stripes(), LEFT, { power: 'P1' }).doc
    doc = paint(doc, LEFT, 'sc').doc
    doc = paint(doc, LEFT, 'army').doc
    doc = paint(doc, LEFT, 'fleet').doc
    expect(provinceAt(doc, LEFT)).toMatchObject({ supplyCenter: true, unit: 'fleet' })
    doc = paint(doc, LEFT, 'fleet').doc
    doc = paint(doc, LEFT, 'sc').doc
    expect(provinceAt(doc, LEFT).unit).toBeUndefined()
    expect(provinceAt(doc, LEFT).supplyCenter).toBe(false)
  })

  it('у морі й на нічиїй землі пояснює, чому не вийшло', () => {
    const sea = paint(stripes(), MID, 'sea').doc
    expect(paint(sea, MID, 'sc')).toEqual({ doc: sea, hint: 'scSea' })
    expect(paint(sea, MID, 'army')).toEqual({ doc: sea, hint: 'unitSea' })
    expect(paint(sea, LEFT, 'army').hint).toBe('unitOwner')
  })

  it('флот без моря поруч ставиться з попередженням', () => {
    const doc = paint(stripes(), LEFT, { power: 'P1' }).doc
    expect(paint(doc, LEFT, 'fleet', false).hint).toBe('fleetInland')
  })
})

describe('готова карта', () => {
  it('проходить перевірку файлу карти, порожні назви отримують номери', () => {
    let doc = paint(stripes(), RIGHT, 'sea').doc
    doc = paint(doc, LEFT, { power: 'P1' }).doc
    doc = paint(doc, LEFT, 'sc').doc
    doc = markRegion(doc, regionsFor(doc), MID, { name: '  Середина ' })
    const r = finishTrace(regionsFor(doc), doc)
    expect(r.ok).toBe(true)
    if (!r.ok) return
    expect(r.bundle.map.provinces.map((p) => [p.name, p.nameEn])).toEqual([
      ['Провінція 1', 'Province 1'],
      ['Середина', undefined],
      ['Море 1', 'Sea 1']
    ])
  })

  it('забагато ділянок дає зрозумілу помилку без побудови', () => {
    const regions = { width: 1, height: 1, count: 401, labels: new Int32Array(1) }
    expect(finishTrace(regions, stripes())).toMatchObject({ ok: false, issue: { code: 'tooManyProvinces' } })
  })
})

describe('фарбування кількох ділянок', () => {
  // три смуги по 40 пікселів
  const strip: Regions = { width: 120, height: 40, count: 3, labels: Int32Array.from({ length: 4800 }, (_, i) => Math.floor((i % 120) / 40)) }
  const describeAll = (d: TraceDoc) => tracedProvinces(strip, d, fallbackName)

  it('море лягає на всі вказані й не знімається з уже пофарбованих', () => {
    const doc = newTraceDoc(120, 40)
    const one = paintRegions(doc, strip, describeAll(doc), [0], 'sea')
    const both = paintRegions(one, strip, describeAll(one), [0, 2], 'sea')
    expect(describeAll(both).map((p) => p.water)).toEqual([true, false, true])
  })
})
