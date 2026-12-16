import { describe, expect, it } from 'vitest'
import { parseUiScale, uiScaleLabel, UI_SCALES } from './uiScale'

describe('масштаб інтерфейсу', () => {
  it('приймає лише значення зі списку', () => {
    for (const s of UI_SCALES) expect(parseUiScale(s)).toBe(s)
    expect(parseUiScale('1.15')).toBe(1.15)
  })
  it('відхиляє сторонні, нескінченні й не числа', () => {
    for (const bad of [0, 2, 1.1, -1, NaN, Infinity, 'abc', '', null, undefined, {}]) expect(parseUiScale(bad)).toBeNull()
  })
  it('підписує у відсотках', () => {
    expect(uiScaleLabel(1.15)).toBe('115 %')
    expect(uiScaleLabel(0.9)).toBe('90 %')
  })
})
