import { describe, expect, it } from 'vitest'
import { createGame, recordFrame, type GameState, type ReplayFrame } from '../core'
import { testMap } from '../core/testkit'
import {
  addBetrayals, aggregate, buildGameRecord, cleanCounts, parseRecord, parseRecords, parseStats, upsertRecord, type GameRecord, type Holder, type RecordInput
} from './stats'

const start = createGame(testMap)
const own = (o: Record<string, string | null>) => ({ ...start.owners, ...o })
const at = (turn: number, phase: ReplayFrame['phase'], owners: ReplayFrame['owners']): ReplayFrame => ({ turn, phase, owners, units: [], winners: [] })

const holders: Record<string, Holder> = { P: { kind: 'human', name: 'Alice' }, Q: { kind: 'bot', level: 'hard' }, R: { kind: 'none' } }

/** P бере p4 у ФОРМІ ходу 2, потім p5, p6 і r1 у ФОРМІ ходу 4 і виграє з 6 ТЦК; Q вибула */
function finished(patch: Partial<RecordInput> = {}): RecordInput {
  const o1 = own({})
  const o2 = own({ p4: 'P' })
  const o3 = own({ p4: 'P', p5: 'P', p6: 'P', p1: 'P' })
  const o4 = own({ p4: 'P', p5: 'P', p6: 'P', p1: 'P', p2: 'P', r1: 'P' })
  const frames = [at(1, 'move', o1), at(2, 'form', o1), at(3, 'move', o2), at(4, 'form', o2), at(5, 'move', o3)]
  const state: GameState = { ...start, turn: 5, phase: 'move', owners: o4, winners: ['P'], eliminated: ['Q'] }
  return { id: 'g1', endedAt: 1000, mode: 'net', mapId: 'test', map: testMap, state, frames, holders, betrayals: { P: 2 }, ...patch }
}

describe('запис завершеної партії', () => {
  it('без переможців запису немає', () => {
    expect(buildGameRecord(finished({ state: { ...start, turn: 3 } }))).toBeNull()
  })

  it('перемога: ходи, переможці, ТЦК наприкінці й максимум', () => {
    const rec = buildGameRecord(finished())!
    expect(rec).toMatchObject({ id: 'g1', mapId: 'test', mode: 'net', drawn: false, winners: ['P'], turns: 4 })
    const p = rec.powers.find((x) => x.power === 'P')!
    expect(p.holder).toEqual({ kind: 'human', name: 'Alice' })
    expect(p.scEnd).toBe(6)
    expect(p.scMax).toBe(6)
    expect(p.betrayals).toBe(2)
  })

  it('найкращий хід це найбільший приріст ТЦК за один ФОРМ', () => {
    // ФОРМ ходу 2 дає +1 (p4), ФОРМ ходу 4 дає +3 (p5, p6, r1) до кінцевого стану
    const rec = buildGameRecord(finished())!
    const p = rec.powers.find((x) => x.power === 'P')!
    expect(p.bestGain).toBe(3)
  })

  it('вибула держава отримує хід вибування, решта ні', () => {
    const o2 = own({ p4: 'P', p5: 'P', p1: 'P', p2: 'P' })
    const frames = [at(1, 'move', own({})), at(2, 'form', own({ p4: 'P' })), at(3, 'move', o2)]
    const rec = buildGameRecord(finished({ frames }))!
    expect(rec.powers.find((x) => x.power === 'Q')!.eliminatedTurn).toBe(2)
    expect(rec.powers.find((x) => x.power === 'P')!.eliminatedTurn).toBeUndefined()
  })

  it('прибрана на старті держава вибула з ходу 1', () => {
    const rec = buildGameRecord(finished({ state: { ...finished().state, eliminated: ['Q', 'R'] }, frames: [at(1, 'move', own({ r1: null }))] }))!
    expect(rec.powers.find((x) => x.power === 'R')!.eliminatedTurn).toBe(1)
    expect(rec.powers.find((x) => x.power === 'R')!.holder).toEqual({ kind: 'none' })
  })

  it('нічия: прапорець і всі, хто ділить перше місце', () => {
    const rec = buildGameRecord(finished({ state: { ...finished().state, winners: ['P', 'Q'], drawn: true } }))!
    expect(rec.drawn).toBe(true)
    expect(rec.winners).toEqual(['P', 'Q'])
  })

  it('назви держав і назва карти потрапляють у запис', () => {
    const rec = buildGameRecord(finished({ mapTitle: 'Моя карта', names: { P: { name: 'Пе', nameEn: 'Pe' } } }))!
    expect(rec.mapTitle).toBe('Моя карта')
    expect(rec.powers[0]).toMatchObject({ name: 'Пе', nameEn: 'Pe' })
  })

  it('запис без кадрів не падає', () => {
    const rec = buildGameRecord(finished({ frames: [] }))!
    expect(rec.powers.every((p) => p.bestGain === 0)).toBe(true)
  })

  it('кінцевий кадр можна дати й самому записом партії', () => {
    const input = finished()
    expect(buildGameRecord({ ...input, frames: recordFrame(input.frames, input.state) })).toEqual(buildGameRecord(input))
  })
})

describe('зради', () => {
  const state = { alliances: [{ a: 'P', b: 'Q', announced: false }] }
  it('рахує лише розрив наявного союзу, по одному на пару', () => {
    const c = addBetrayals({}, state, [['P', 'Q'], ['P', 'Q'], ['Q', 'R'], ['R', 'P']])
    expect(c).toEqual({ P: 1 })
  })
  it('обоє зраджують одночасно: кожному по одній', () => {
    expect(addBetrayals({ P: 1 }, state, [['P', 'Q'], ['Q', 'P']])).toEqual({ P: 2, Q: 1 })
  })
  it('очищення лічильника зі збереження', () => {
    expect(cleanCounts({ P: 2, X: 3, Q: -1, R: 1.5, S: 'a' }, ['P', 'Q', 'R'])).toEqual({ P: 2 })
    expect(cleanCounts('x', ['P'])).toEqual({})
  })
})

const rec = (id: string, over: Partial<GameRecord> = {}): GameRecord => buildGameRecord(finished({ id }))! && { ...buildGameRecord(finished({ id }))!, ...over }

describe('рейтинг', () => {
  const human = (name: string, power: string, extra: object = {}) => ({ power, holder: { kind: 'human' as const, name }, scEnd: 0, scMax: 0, betrayals: 0, bestGain: 0, ...extra })

  it('партії, перемоги, нічиї, вибування, зради й найкращий хід', () => {
    const list: GameRecord[] = [
      rec('a', { endedAt: 1, winners: ['P'], powers: [human('Alice', 'P', { betrayals: 1, bestGain: 3 }), human('Bob', 'Q', { eliminatedTurn: 4 })] }),
      rec('b', { endedAt: 2, drawn: true, winners: ['P', 'Q'], powers: [human('alice ', 'P', { bestGain: 5 }), human('Bob', 'Q')] }),
      rec('c', { endedAt: 3, winners: ['Q'], powers: [human('Alice', 'P', { eliminatedTurn: 6, betrayals: 2 }), human('Bob', 'Q', { bestGain: 2 })] })
    ]
    const [alice, bob] = aggregate(list)
    expect(alice).toMatchObject({ name: 'Alice', games: 3, wins: 1, draws: 1, eliminations: 1, betrayals: 3, bestGain: 5 })
    expect(alice!.winRate).toBeCloseTo(1 / 3)
    expect(bob).toMatchObject({ name: 'Bob', games: 3, wins: 1, draws: 1, eliminations: 1 })
  })

  it('боти й нейтральні не в рейтингу, одна людина з двома державами це одна партія', () => {
    const list = [rec('a', { winners: ['P'], powers: [human('Al', 'P'), human('Al', 'Q'), { ...human('x', 'R'), holder: { kind: 'bot' as const, level: 'easy' as const } }] })]
    const stats = aggregate(list)
    expect(stats).toHaveLength(1)
    expect(stats[0]).toMatchObject({ games: 1, wins: 1 })
  })

  it('порядок: перемоги, частка, партії, нікнейм', () => {
    const win = (name: string, wins: number, games: number): GameRecord[] =>
      Array.from({ length: games }, (_, i) => rec(`${name}${i}`, { endedAt: i, winners: i < wins ? ['P'] : ['Q'], powers: [human(name, 'P'), human(`${name}-opp`, 'Q')] }))
    const names = aggregate([...win('B', 2, 2), ...win('A', 2, 4), ...win('C', 2, 2)]).filter((s) => !s.name.endsWith('-opp')).map((s) => s.name)
    expect(names).toEqual(['B', 'C', 'A'])
  })

  it('без записів порожньо', () => expect(aggregate([])).toEqual([]))
})

describe('перевірка з диска', () => {
  const good = buildGameRecord(finished())!
  it('справжній запис проходить круг JSON', () => {
    expect(parseRecord(JSON.parse(JSON.stringify(good)))).toEqual(good)
  })
  it('бот «Ветеран» теж проходить перевірку', () => {
    const vet = { ...good, powers: good.powers.map((p) => (p.holder.kind === 'bot' ? { ...p, holder: { kind: 'bot' as const, level: 'veteran' as const } } : p)) }
    expect(parseRecord(JSON.parse(JSON.stringify(vet)))).toEqual(vet)
  })
  it.each([
    ['не об’єкт', 5],
    ['без id', { ...good, id: undefined }],
    ['довгий id', { ...good, id: 'x'.repeat(200) }],
    ['негативні ходи', { ...good, turns: -1 }],
    ['невідомий режим', { ...good, mode: 'hot' }],
    ['дивний власник', { ...good, powers: [{ ...good.powers[0], holder: { kind: 'human' } }] }],
    ['дробове число', { ...good, powers: [{ ...good.powers[0], scEnd: 1.5 }] }],
    ['надто багато держав', { ...good, powers: Array.from({ length: 30 }, () => good.powers[0]) }],
    ['бот без рівня', { ...good, powers: [{ ...good.powers[0], holder: { kind: 'bot', level: 'god' } }] }]
  ])('відкидає: %s', (_n, bad) => expect(parseRecord(bad)).toBeNull())

  it('зайві поля відкидаються', () => {
    expect(parseRecord({ ...good, evil: '<script>' })).not.toHaveProperty('evil')
  })
  it('parseRecords: недійсні записи пропускає, не масив дає null, ліміт лишає найновіші', () => {
    expect(parseRecords([good, 5, { x: 1 }], 10)).toEqual([good])
    expect(parseRecords({}, 10)).toBeNull()
    const many = Array.from({ length: 5 }, (_, i) => ({ ...good, id: `g${i}` }))
    expect(parseRecords(many, 3)!.map((r) => r.id)).toEqual(['g2', 'g3', 'g4'])
  })
  it('parseStats: потрібна версія 1', () => {
    expect(parseStats({ v: 1, records: [good] })).toEqual([good])
    expect(parseStats({ v: 2, records: [] })).toBeNull()
    expect(parseStats([good])).toBeNull()
  })
})

describe('додавання запису', () => {
  const a = rec('a')
  it('новий id додається, старий з іншим результатом замінюється', () => {
    expect(upsertRecord([a], rec('b'), 10).map((r) => r.id)).toEqual(['a', 'b'])
    const changed = { ...a, turns: a.turns + 2, endedAt: 99 }
    expect(upsertRecord([a], changed, 10)).toEqual([changed])
  })
  it('той самий результат не змінює запис і дату', () => {
    expect(upsertRecord([a], { ...a, endedAt: 5000 }, 10)).toEqual([a])
  })
  it('ліміт відкидає найстаріші', () => {
    const list = ['a', 'b', 'c'].map((id) => rec(id))
    expect(upsertRecord(list, rec('d'), 3).map((r) => r.id)).toEqual(['b', 'c', 'd'])
  })
})
