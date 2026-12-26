import { describe, expect, it } from 'vitest'
import { regionAt, regionsOf } from './regions'
import { WALL_WIDTH, type Stroke } from './types'
import { rasterWalls } from './walls'

const size = { width: 100, height: 100 }
const wall = (pts: Stroke['pts'], width = WALL_WIDTH): Stroke => ({ kind: 'wall', pts, width })
const erase = (pts: Stroke['pts'], width: number): Stroke => ({ kind: 'erase', pts, width })
const count = (strokes: Stroke[]): number => regionsOf(rasterWalls({ ...size, strokes }, null), 100, 100).count

describe('штрихи в межі', () => {
  it('діагональна межа олівцем не протікає', () => {
    expect(count([wall([[0, 0], [99, 99]])])).toBe(2)
    expect(count([wall([[0, 70], [99, 13]])])).toBe(2)
  })
  it('гумка відкриває прохід і зливає дві ділянки', () => {
    expect(count([wall([[50, 0], [50, 99]])])).toBe(2)
    expect(count([wall([[50, 0], [50, 99]]), erase([[50, 50]], 10)])).toBe(1)
  })
  it('штрихи діють по черзі', () => {
    expect(count([erase([[50, 50]], 10), wall([[50, 0], [50, 99]])])).toBe(2)
  })
  it('кінці круглі, товщина відповідає штриху', () => {
    const mask = rasterWalls({ ...size, strokes: [wall([[30, 30], [60, 30]], 9)] }, null)
    expect(mask[30 * 100 + 26]).toBe(1)
    expect(mask[34 * 100 + 45]).toBe(1)
    expect(mask[35 * 100 + 45]).toBe(0)
    expect(mask[34 * 100 + 26]).toBe(0)
  })
  it('починає з копії автоматичних меж і не змінює її', () => {
    const auto = new Uint8Array(100 * 100)
    auto[5050] = 1
    const mask = rasterWalls({ ...size, strokes: [erase([[50, 50]], 5)] }, auto)
    expect(mask[5050]).toBe(0)
    expect(auto[5050]).toBe(1)
  })
  it('обрізає штрихи, що виходять за полотно', () => {
    const mask = rasterWalls({ ...size, strokes: [wall([[-20, 50], [130, 50]])] }, null)
    const regions = regionsOf(mask, 100, 100)
    expect(regionAt(regions, [10, 10])).not.toBe(regionAt(regions, [10, 90]))
    expect(mask.length).toBe(10000)
  })
})
