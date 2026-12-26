import { describe, expect, it } from 'vitest'
import { bundledDoc } from './bundledMaps'
import { addCoast } from './coastEdit'
import { MAP_LIMITS } from '../../shared/mapCheck'
import { setProvince, setStartUnit, validateDoc, type EditorDoc } from './mapEdit'
import { addPower, freePowerColor, freePowerId, powerStats, removePower, setPower } from './powerEdit'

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
const ok = (r: ReturnType<typeof addPower>) => { if (!r.ok) throw new Error(r.error); return r.doc }

describe('powerEdit', () => {
  it('додає державу з унікальним id і trimmed назвами', () => {
    const d = ok(addPower(base(), { name: ' Нова ', nameEn: ' New ', color: '#ABCDEF' }))
    expect(d.map.powers).toEqual(['A', 'B', 'P1'])
    expect(d.view.powers.P1).toEqual({ name: 'Нова', nameEn: 'New', color: '#abcdef' })
    expect(freePowerId(d)).toBe('P2')
  })
  it('id не збігається з наявним P1', () => {
    const doc = base()
    doc.map.powers.push('P1')
    expect(freePowerId(doc)).toBe('P2')
  })
  it('відхиляє порожню назву, поганий колір і перевищення ліміту', () => {
    expect(addPower(base(), { name: ' ', color: '#ffffff' }).ok).toBe(false)
    expect(addPower(base(), { name: 'Н', color: 'red' }).ok).toBe(false)
    let d = base()
    for (let i = 0; i < 10; i++) d = ok(addPower(d, { name: `N${i}`, color: '#ffffff' }))
    expect(d.map.powers).toHaveLength(MAP_LIMITS.powersMax)
    expect(addPower(d, { name: 'Ще', color: '#ffffff' }).ok).toBe(false)
  })
  it('новий колір ще не використаний', () => {
    const d = base()
    const c = freePowerColor(d)
    expect(Object.values(d.view.powers).some((p) => p.color === c)).toBe(false)
    let many = d
    for (let i = 0; i < 10; i++) many = ok(addPower(many, { name: `N${i}`, color: freePowerColor(many) }))
    const colors = Object.values(many.view.powers).map((p) => p.color)
    expect(new Set(colors).size).toBe(colors.length)
  })
  it('setPower змінює поля, ігнорує поганий колір і прибирає порожню nameEn', () => {
    let d = setPower(base(), 'A', { nameEn: 'Alpha', color: '#ff0000' })
    expect(d.view.powers.A).toEqual({ name: 'А', nameEn: 'Alpha', color: '#ff0000' })
    d = setPower(d, 'A', { nameEn: '', color: 'oops' })
    expect(d.view.powers.A).toEqual({ name: 'А', color: '#ff0000' })
    expect(setPower(base(), 'Z', { name: 'Я' })).toEqual(base())
  })
  it('removePower: нейтралізує провінції, прибирає юніти, не нижче двох', () => {
    expect(removePower(base(), 'A').ok).toBe(false)
    const three = ok(addPower(base(), { name: 'С', color: '#333333' }))
    const d = ok(removePower(three, 'A'))
    expect(d.map.powers).toEqual(['B', 'P1'])
    expect(d.view.powers.A).toBeUndefined()
    const x = d.map.provinces.find((p) => p.id === 'x')!
    expect(x.initialOwner).toBeUndefined()
    expect(x.supplyCenter).toBe(true)
    expect(d.map.startUnits).toEqual([{ owner: 'B', type: 'army', at: 'y' }])
    expect(removePower(three, 'nope').ok).toBe(false)
  })
  it('powerStats рахує рідні ТЦК і юніти', () => {
    expect(powerStats(base(), 'A')).toEqual({ centers: 1, units: 1 })
  })
  it('validateDoc: порожня назва держави це проблема', () => {
    expect(validateDoc(setPower(bundledDoc('europe'), 'GBR', { name: '' })).length).toBeGreaterThan(0)
  })
})

describe('карта, зібрана інструментами редактора, грабельна', () => {
  it('нова держава з рідним ТЦК, юнітом і розділеним берегом', () => {
    const start = bundledDoc('europe')
    expect(validateDoc(start)).toEqual([])
    let d = ok(addPower(start, { name: 'Нова', nameEn: 'New', color: '#00ffaa' }))
    const id = d.map.powers[d.map.powers.length - 1]!
    const free = d.map.provinces.find((p) => p.type === 'coast' && !p.initialOwner && !p.supplyCenter && d.map.fleetEdges.some((e) => e.includes(p.id)))!
    d = setProvince(d, free.id, { supplyCenter: true, initialOwner: id })
    d = setStartUnit(d, free.id, 'fleet')
    const r = addCoast(d, free.id, 'nc')
    if (!r.ok) throw new Error(r.error)
    expect(r.doc.map.startUnits.some((u) => u.at === `${free.id}/nc`)).toBe(true)
    expect(validateDoc(r.doc)).toEqual([])
  })
})
