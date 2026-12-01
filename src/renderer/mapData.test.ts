import { describe, expect, it } from 'vitest'
import { validateMap } from '../core'
import { demoMap, demoView } from './mapData'

describe('демо-карта', () => {
  it('проходить перевірку карти', () => {
    expect(validateMap(demoMap)).toEqual([])
  })

  it('кожна провінція має геометрію для малювання', () => {
    for (const id of Object.keys(demoMap.provinces)) expect(demoView.geometry[id], id).toBeDefined()
  })

  it('кожна держава має колір', () => {
    for (const p of demoMap.powers) expect(demoView.powers[p]?.color, p).toBeDefined()
  })
})
