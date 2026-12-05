import { describe, expect, it } from 'vitest'
import { MAPS } from '../../shared/maps'
import { EXAMPLES, exampleBox, resolveExample } from './examples'

const { map, view } = MAPS['europe']!

describe('приклади ходів в інструкції', () => {
  it.each(EXAMPLES.map((ex) => [ex.id, ex] as const))('%s: рушій дає описаний результат', (_, ex) => {
    const { units, report } = resolveExample(map, ex)
    for (const r of Object.values(report)) expect(r.invalid).toBe(false)
    const where = Object.fromEntries(Object.keys(ex.expect).map((id) => [id, units.find((u) => u.id === id)?.at ?? null]))
    expect(where).toEqual(ex.expect)
  })
  it('у кожного прикладу є ділянка карти 4:3', () => {
    for (const ex of EXAMPLES) {
      const b = exampleBox(view, ex)
      expect(b.w / b.h).toBeCloseTo(4 / 3)
    }
  })
})
