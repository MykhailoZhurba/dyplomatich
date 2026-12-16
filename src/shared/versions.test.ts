import { describe, expect, it } from 'vitest'
import { compareVersions, isVersion } from './versions'

describe('номери версій', () => {
  it('isVersion приймає лише X.Y.Z', () => {
    for (const ok of ['0.4.0', '1.20.300', '0001.0.0']) expect(isVersion(ok)).toBe(true)
    for (const bad of ['v0.4.0', '0.4', '0.4.0.1', '0.4.0-rc1', '../0.4.0', '0.4.0/..', '', ' 0.4.0', '12345.0.0', 4, null, undefined, {}]) expect(isVersion(bad)).toBe(false)
  })

  it('compareVersions порівнює числа, а не рядки', () => {
    expect(compareVersions('0.10.0', '0.9.0')).toBeGreaterThan(0)
    expect(compareVersions('0.4.0', '0.4.1')).toBeLessThan(0)
    expect(compareVersions('1.0.0', '0.99.99')).toBeGreaterThan(0)
    expect(compareVersions('0.4.0', '0.4.0')).toBe(0)
  })
})
