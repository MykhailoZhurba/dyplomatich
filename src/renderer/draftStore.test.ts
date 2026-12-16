import { describe, expect, it } from 'vitest'
import type { Order } from '../core'
import { stateWith } from '../core/testkit'
import { emptyDraft, inviteGameKey, isEmptyDraft, loadDraft, MAX_DRAFT_GAMES, pruneDraft, saveDraft, type DraftData, type DraftRef } from './draftStore'

const memory = () => {
  const m = new Map<string, string>()
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), raw: m }
}

const ref: DraftRef = { game: 'net:1', turn: 3, phase: 'move', power: 'P' }
const hold: Order = { type: 'hold', unit: 'a' }
const draft = (patch: Partial<DraftData> = {}): DraftData => ({ ...emptyDraft(), orders: { a: hold }, ...patch })

describe('збереження чернеток', () => {
  it('зберігає й повертає чернетку цієї гри, ходу, фази й держави', () => {
    const st = memory()
    const full = draft({ betray: ['Q'], retreats: { a: 'p0' }, builds: { 'P:p1': 'army' }, disbands: ['a'] })
    saveDraft(st, ref, full)
    expect(loadDraft(st, ref)).toEqual(full)
    expect(loadDraft(st, { ...ref, turn: 4 })).toBeNull()
    expect(loadDraft(st, { ...ref, phase: 'form' })).toBeNull()
    expect(loadDraft(st, { ...ref, power: 'Q' })).toBeNull()
    expect(loadDraft(st, { ...ref, game: 'net:2' })).toBeNull()
  })

  it('порожня чернетка стирає запис', () => {
    const st = memory()
    saveDraft(st, ref, draft())
    saveDraft(st, ref, emptyDraft())
    expect(loadDraft(st, ref)).toBeNull()
    expect(isEmptyDraft(emptyDraft())).toBe(true)
  })

  it('запис за новий хід чи фазу прибирає старі записи тієї самої гри, чужих ігор не чіпає', () => {
    const st = memory()
    saveDraft(st, ref, draft(), 1)
    saveDraft(st, { ...ref, game: 'net:other' }, draft(), 2)
    saveDraft(st, { ...ref, turn: 4 }, draft(), 3)
    expect(loadDraft(st, ref)).toBeNull()
    expect(loadDraft(st, { ...ref, turn: 4 })).not.toBeNull()
    expect(loadDraft(st, { ...ref, game: 'net:other' })).not.toBeNull()
    // порожня чернетка нового ходу теж прибирає старий хід
    saveDraft(st, { ...ref, turn: 5 }, emptyDraft(), 4)
    expect(loadDraft(st, { ...ref, turn: 4 })).toBeNull()
  })

  it('тримає не більше MAX_DRAFT_GAMES ігор, витісняючи найстаріші', () => {
    const st = memory()
    for (let i = 0; i < MAX_DRAFT_GAMES + 5; i++) saveDraft(st, { ...ref, game: `g${i}` }, draft(), i + 1)
    expect(loadDraft(st, { ...ref, game: 'g0' })).toBeNull()
    expect(loadDraft(st, { ...ref, game: 'g4' })).toBeNull()
    expect(loadDraft(st, { ...ref, game: 'g5' })).not.toBeNull()
    expect(loadDraft(st, { ...ref, game: `g${MAX_DRAFT_GAMES + 4}` })).not.toBeNull()
  })

  it('зіпсоване сховище читається як порожнє, а сміття в записах відкидається', () => {
    const st = memory()
    st.setItem('order-drafts', '{зламано')
    expect(loadDraft(st, ref)).toBeNull()
    st.setItem('order-drafts', JSON.stringify({ v: 1, entries: [
      { ...ref, at: 1, data: { orders: { a: hold, b: { type: 'bogus', unit: 'b' }, c: { type: 'hold', unit: 'zzz' } }, betray: ['Q', 7], retreats: { a: 'p0', b: 5 }, builds: 'x', disbands: 'y' } },
      { game: 5 }
    ] }))
    expect(loadDraft(st, ref)).toEqual({ orders: { a: hold }, betray: ['Q'], retreats: { a: 'p0' }, builds: {}, disbands: [] })
    // сховище без setItem-помилок: переповнене лише мовчки не пише
    const full = { getItem: () => null, setItem: () => { throw new Error('quota') } }
    expect(() => saveDraft(full, ref, draft())).not.toThrow()
  })
})

describe('очищення чернетки за станом', () => {
  const state = stateWith([['a', 'P', 'army', 'p1'], ['q', 'Q', 'army', 'p4']])

  it('лишає накази й розпуск лише існуючих юнітів потрібної держави', () => {
    const data = draft({ orders: { a: hold, q: { type: 'hold', unit: 'q' }, gone: { type: 'hold', unit: 'gone' } }, disbands: ['a', 'q', 'gone'], betray: ['Q'], builds: { 'P:p2': 'army' } })
    expect(pruneDraft(state, data, 'P')).toEqual({ orders: { a: hold }, betray: ['Q'], retreats: {}, builds: { 'P:p2': 'army' }, disbands: ['a'] })
    expect(Object.keys(pruneDraft(state, data).orders).sort()).toEqual(['a', 'q'])
  })

  it('відступи лишаються лише для юнітів, які справді відступають', () => {
    const withRetreat = { ...state, retreats: [{ unit: state.units[0]!, from: 'p1', attackedFrom: 'p0' }] } as unknown as typeof state
    expect(pruneDraft(withRetreat, draft({ retreats: { a: 'p0', q: 'p4' } }), 'P').retreats).toEqual({ a: 'p0' })
  })
})

describe('ключ мережевої гри', () => {
  it('стабільний для одного коду, різний для різних, без самого коду всередині', () => {
    const code = 'DYP2-eyJyb29tIjoiYWJjIiwicGFzcyI6InNlY3JldCJ9'
    expect(inviteGameKey(code)).toBe(inviteGameKey(`  ${code} `))
    expect(inviteGameKey(code)).not.toBe(inviteGameKey(`${code}x`))
    expect(inviteGameKey(code)).toMatch(/^net:[0-9a-f]{16}$/)
    expect(inviteGameKey(code)).not.toContain('eyJ')
  })
})
