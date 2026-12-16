import { describe, expect, it } from 'vitest'
import { patternGeometry, patternIndexes, patternKey, patternSpec } from './patterns'

describe('візерунки держав', () => {
  it('унікальні для перших 12 держав і далі (до 60)', () => {
    for (const n of [12, 60]) {
      const keys = new Set(Array.from({ length: n }, (_, i) => patternKey(patternSpec(i))))
      expect(keys.size).toBe(n)
    }
  })
  it('унікальні й за самою геометрією, не лише за ключем', () => {
    const geo = new Set(Array.from({ length: 12 }, (_, i) => JSON.stringify(patternGeometry(patternSpec(i)))))
    expect(geo.size).toBe(12)
  })
  it('детерміновані', () => {
    expect(patternSpec(5)).toEqual(patternSpec(5))
    expect(patternGeometry(patternSpec(9))).toEqual(patternGeometry(patternSpec(9)))
  })
  it('перше коло різниться формою або нахилом', () => {
    const keys = new Set(Array.from({ length: 8 }, (_, i) => { const s = patternSpec(i); return `${s.kind}:${s.angle}` }))
    expect(keys.size).toBe(8)
  })
  it('кожна плитка щось малює і має додатний розмір', () => {
    for (let i = 0; i < 30; i++) {
      const g = patternGeometry(patternSpec(i))
      expect(g.size).toBeGreaterThan(0)
      expect(g.strokes.length + g.fills.length).toBeGreaterThan(0)
    }
  })
  it('некоректний номер не ламає', () => {
    expect(patternSpec(-3)).toEqual(patternSpec(0))
    expect(patternSpec(2.7)).toEqual(patternSpec(2))
  })
  it('номер візерунка за порядком держав', () => {
    expect(patternIndexes(['a', 'b', 'c'])).toEqual({ a: 0, b: 1, c: 2 })
  })
})
