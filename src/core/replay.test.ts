import { describe, expect, it } from 'vitest'
import { createGame } from './game'
import { recordFrame, stateAt } from './replay'
import { testMap } from './testkit'

describe('запис партії', () => {
  const s0 = createGame(testMap)

  it('додає кадр кожної нової фази', () => {
    const f = recordFrame(recordFrame([], s0), { ...s0, phase: 'paint' })
    expect(f.map((x) => x.phase)).toEqual(['move', 'paint'])
  })

  it('замінює кадр тієї самої фази', () => {
    const moved = { ...s0, units: s0.units.slice(1) }
    const f = recordFrame(recordFrame([], s0), moved)
    expect(f).toHaveLength(1)
    expect(f[0]!.units).toHaveLength(s0.units.length - 1)
  })

  it('відкат прибирає кадри після нього', () => {
    let f = recordFrame([], s0)
    f = recordFrame(f, { ...s0, phase: 'paint' })
    f = recordFrame(f, { ...s0, turn: 2 })
    f = recordFrame(f, { ...s0, phase: 'retreat' })
    expect(f.map((x) => `${x.turn}${x.phase}`)).toEqual(['1move', '1retreat'])
  })

  it('stateAt показує кадр без відступів', () => {
    const f = recordFrame([], s0)[0]!
    const st = stateAt({ ...s0, turn: 9, retreats: [{ unit: s0.units[0]!, attackFrom: 'x' }] }, f)
    expect(st.turn).toBe(1)
    expect(st.retreats).toEqual([])
  })
})
