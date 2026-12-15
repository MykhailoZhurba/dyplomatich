import { describe, expect, it } from 'vitest'
import { createGame } from './game'
import { recordCheckpoint, recordFrame, stateAt } from './replay'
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

describe('контрольні точки відкату', () => {
  const s0 = createGame(testMap)
  it('тримає ПЕРШИЙ стан фази й не замінює його правкою', () => {
    const edited = { ...s0, units: s0.units.slice(1) }
    const list = recordCheckpoint(recordCheckpoint([], s0), edited)
    expect(list).toHaveLength(1)
    expect(list[0]).toBe(s0)
  })
  it('нова фаза додається, ранішa відкидає пізніші', () => {
    let list = recordCheckpoint([], s0)
    list = recordCheckpoint(list, { ...s0, phase: 'paint' })
    list = recordCheckpoint(list, { ...s0, turn: 2 })
    expect(list.map((x) => `${x.turn}${x.phase}`)).toEqual(['1move', '1paint', '2move'])
    list = recordCheckpoint(list, { ...s0, phase: 'retreat' })
    expect(list.map((x) => `${x.turn}${x.phase}`)).toEqual(['1move', '1retreat'])
  })
  it('тримає лише останні cap точок', () => {
    let list: ReturnType<typeof recordCheckpoint> = []
    for (let turn = 1; turn <= 5; turn++) list = recordCheckpoint(list, { ...s0, turn }, 3)
    expect(list.map((x) => x.turn)).toEqual([3, 4, 5])
  })
})
