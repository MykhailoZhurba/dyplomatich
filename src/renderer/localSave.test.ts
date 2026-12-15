import { describe, expect, it } from 'vitest'
import { applyMovePhase, createGame } from '../core'
import { demoMap } from './mapData'
import { loadLocalSave, worthSaving, writeLocalSave, type LocalSave } from './localSave'

const memory = () => {
  const m = new Map<string, string>()
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) }
}

describe('автозбереження локальної гри', () => {
  const start = createGame(demoMap)
  const moved = applyMovePhase(demoMap, start, []).state
  const save: LocalSave = { v: 1, mode: 'solo', mapId: 'demo', human: 'P', botLevel: 'easy', game: moved, log: ['x'], chat: [], frames: [], savedAt: 1 }

  it('зберігає й повертає партію', () => {
    const st = memory()
    writeLocalSave(st, save)
    expect(loadLocalSave(st, () => true)).toEqual(save)
  })

  it('не повертає завершену партію, невідому карту чи зіпсований запис', () => {
    const st = memory()
    writeLocalSave(st, { ...save, game: { ...moved, winners: ['P'] } })
    expect(loadLocalSave(st, () => true)).toBeNull()
    writeLocalSave(st, save)
    expect(loadLocalSave(st, () => false)).toBeNull()
    st.setItem('local-save', '{зламано')
    expect(loadLocalSave(st, () => true)).toBeNull()
  })

  it('сам початок партії не зберігається', () => {
    expect(worthSaving(start)).toBe(false)
    expect(worthSaving(moved)).toBe(true)
  })
})
