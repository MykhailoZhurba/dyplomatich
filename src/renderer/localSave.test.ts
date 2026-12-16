import { describe, expect, it } from 'vitest'
import { applyMovePhase, createGame } from '../core'
import { demoMap } from './mapData'
import europeDef from '../../maps/europe/map.json'
import { MAPS } from '../shared/maps'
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

  it('власна карта лежить у збереженні: партія читається, навіть якщо карти немає в бібліотеці', () => {
    const st = memory()
    const custom: LocalSave = { ...save, mapId: 'c-0123456789abcdef', customMap: { title: 'Моя', map: europeDef as never, view: MAPS['europe']!.view } }
    writeLocalSave(st, custom)
    expect(loadLocalSave(st, () => false)?.customMap?.title).toBe('Моя')
  })

  it('без карти й без customMap, чи з зіпсованою вбудованою картою, партія не читається', () => {
    const st = memory()
    writeLocalSave(st, { ...save, mapId: 'c-0123456789abcdef' })
    expect(loadLocalSave(st, () => false)).toBeNull()
    const view = MAPS['europe']!.view
    const custom = { title: 'Моя', map: { ...europeDef, startUnits: [] } as never, view }
    writeLocalSave(st, { ...save, mapId: 'c-0123456789abcdef', customMap: custom })
    expect(loadLocalSave(st, () => false)).toBeNull()
    // id вбудованої карти не годиться для customMap
    writeLocalSave(st, { ...save, mapId: 'ghost', customMap: { title: 'x', map: europeDef as never, view } })
    expect(loadLocalSave(st, () => false)).toBeNull()
  })

  it('мітки зберігаються разом з партією, а старе збереження без них читається', () => {
    const st = memory()
    writeLocalSave(st, { ...save, notes: [{ prov: 'a1', text: 'ворог тут' }] })
    expect(loadLocalSave(st, () => true)?.notes).toEqual([{ prov: 'a1', text: 'ворог тут' }])
    writeLocalSave(st, save)
    expect(loadLocalSave(st, () => true)?.notes).toBeUndefined()
    st.setItem('local-save', JSON.stringify({ ...save, notes: [{ prov: 5 }, { prov: 'a', text: 'ok' }] }))
    expect(loadLocalSave(st, () => true)?.notes).toEqual([{ prov: 'a', text: 'ok' }])
  })
})
