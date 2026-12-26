import { describe, expect, it } from 'vitest'
import { extendLine, linePoints, near, shortenLine, startLine } from './line'
import { fileError, MAX_FILE, targetSize } from './pictureSize'
import { snapToWall } from './snapWall'
import { paintedColors, paintOverlay, regionTints } from './tint'
import type { Regions } from '../../../shared/mapTrace/types'

describe('картинка', () => {
  it('приймає лише PNG, JPG і WebP до 25 МБ', () => {
    expect(fileError('image/webp', 10)).toBeNull()
    expect(fileError('image/gif', 10)).toBe('type')
    expect(fileError('image/png', MAX_FILE + 1)).toBe('big')
  })

  it('довша сторона стає 1700 і зменшенням, і збільшенням', () => {
    expect(targetSize(3400, 2000)).toEqual({ width: 1700, height: 1000 })
    expect(targetSize(200, 400)).toEqual({ width: 850, height: 1700 })
  })

  it('відхиляє замалі й надто витягнуті', () => {
    expect(targetSize(99, 500)).toBe('small')
    expect(targetSize(4000, 200)).toBe('narrow')
  })
})

describe('прилипання олівця', () => {
  const mask = new Uint8Array(100 * 100)
  mask[50 * 100 + 40] = 1

  it('до найближчої межі в радіусі', () => {
    expect(snapToWall(mask, 100, 100, [44, 52], 8)).toEqual([40, 50])
    expect(snapToWall(mask, 100, 100, [60, 50], 8)).toEqual([60, 50])
  })

  it('до краю полотна й у кут', () => {
    expect(snapToWall(mask, 100, 100, [5, 30], 8)).toEqual([0, 30])
    expect(snapToWall(null, 100, 100, [96, 97], 8)).toEqual([99, 99])
    expect(snapToWall(null, 100, 100, [-20, 30], 8)).toEqual([0, 30])
  })
})

describe('незакінчена лінія', () => {
  it('склеює відрізки без повторів і коротшає по точці', () => {
    const line = extendLine(extendLine(startLine([0, 0]), [2, 0], [[0, 0], [2, 0]]), [2, 2], [[2, 0], [2, 2]])
    expect(linePoints(line)).toEqual([[0, 0], [2, 0], [2, 2]])
    const shorter = shortenLine(line)!
    expect(linePoints(shorter)).toEqual([[0, 0], [2, 0]])
    expect(shortenLine(startLine([1, 1]))).toBeNull()
    expect(near([0, 0], [3, 4], 5)).toBe(true)
  })
})

describe('накладка', () => {
  const regions = { width: 4, height: 1, count: 2, labels: Int32Array.from([0, 0, 1, 1]) }

  it('сусідні ділянки мають різні кольори', () => {
    const [a, b] = regionTints(regions)
    expect(a).not.toBe(b)
  })

  it('шов між ділянками темний, решта кольору ділянки', () => {
    const wide: Regions = { width: 4, height: 1, count: 2, labels: Int32Array.from([0, 0, 1, 1]) }
    const out = paintOverlay(wide, ['#10203040', '#506070ff'])
    expect(out[0]).toBe(0x40302010)
    expect(out[1]! >>> 24).toBe(255)
    expect(out[2]).toBe(out[1])
    expect(out[3]).toBe(0xff706050)
  })

  it('лінію, що нічого не відділяє, видно; біля шва її не дублюємо', () => {
    const n = 40
    const long: Regions = { width: n, height: 1, count: 2, labels: Int32Array.from({ length: n }, (_, i) => (i < 20 ? 0 : 1)) }
    const at = (...xs: number[]) => Uint8Array.from({ length: n }, (_, i) => (xs.includes(i) ? 1 : 0))
    const out = paintOverlay(long, ['#10203040', '#506070ff'], { wall: at(3, 17, 35), drawn: at(3) })
    expect(out[3]).not.toBe(out[0]) // штрих гравця
    expect(out[35]).not.toBe(out[39]) // знайдена лінія
    expect(out[35]).not.toBe(out[3])
    expect(out[17]).toBe(out[0]) // край товстої межі
  })

  it('неторкнута земля прозоріша за пофарбовану', () => {
    const base = { id: 'p1', name: 'x', supplyCenter: false }
    const [land, sea, blocked] = paintedColors([{ ...base, water: false }, { ...base, water: true }, { ...base, water: false, impassable: true }], [])
    expect(parseInt(land!.slice(7), 16)).toBeLessThan(parseInt(sea!.slice(7), 16))
    expect(blocked!.slice(7)).toBe(sea!.slice(7))
    expect(blocked!.slice(0, 7)).not.toBe(land!.slice(0, 7))
  })
})
