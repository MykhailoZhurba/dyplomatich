import { describe, expect, it } from 'vitest'
import { canAddNote, cleanNotes, loadNotes, MAX_GAMES, MAX_NOTE_LEN, MAX_NOTES, saveNotes, setNote } from './notes'

const memory = () => {
  const m = new Map<string, string>()
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) }
}

describe('приватні мітки на карті', () => {
  it('додає, змінює й прибирає мітку, не змінюючи старий список', () => {
    const a = setNote([], 'p1', ' Тут їхній флот ')
    expect(a).toEqual([{ prov: 'p1', text: 'Тут їхній флот' }])
    const b = setNote(a, 'p1', 'Вже пішли')
    expect(b).toEqual([{ prov: 'p1', text: 'Вже пішли' }])
    expect(a[0]!.text).toBe('Тут їхній флот')
    expect(setNote(b, 'p2', 'x')).toHaveLength(2)
    expect(setNote(b, 'p1', '   ')).toEqual([])
  })

  it('текст обрізається до ліміту', () => {
    expect(setNote([], 'p1', 'я'.repeat(500))[0]!.text).toHaveLength(MAX_NOTE_LEN)
  })

  it('не більше MAX_NOTES міток у партії', () => {
    const many = Array.from({ length: MAX_NOTES }, (_, i) => ({ prov: `p${i}`, text: 'x' }))
    expect(canAddNote(many, 'new')).toBe(false)
    expect(canAddNote(many, 'p3')).toBe(true)
    expect(setNote(many, 'new', 'y')).toHaveLength(MAX_NOTES)
    expect(cleanNotes([...many, { prov: 'extra', text: 'z' }])).toHaveLength(MAX_NOTES)
  })

  it('кожна партія має свої мітки, між запусками вони зберігаються', () => {
    const st = memory()
    saveNotes(st, 'g1', [{ prov: 'p1', text: 'один' }])
    saveNotes(st, 'g2', [{ prov: 'p2', text: 'два' }])
    expect(loadNotes(st, 'g1')).toEqual([{ prov: 'p1', text: 'один' }])
    expect(loadNotes(st, 'g2')).toEqual([{ prov: 'p2', text: 'два' }])
    expect(loadNotes(st, 'g3')).toEqual([])
  })

  it('порожній список прибирає запис партії', () => {
    const st = memory()
    saveNotes(st, 'g1', [{ prov: 'p1', text: 'x' }])
    saveNotes(st, 'g1', [])
    expect(JSON.parse(st.getItem('map-notes')!).games).toEqual({})
  })

  it('партій зберігається не більше MAX_GAMES: витісняються найстаріші', () => {
    const st = memory()
    for (let i = 0; i < MAX_GAMES + 5; i++) saveNotes(st, `g${i}`, [{ prov: 'p', text: 'x' }], i + 1)
    expect(Object.keys(JSON.parse(st.getItem('map-notes')!).games)).toHaveLength(MAX_GAMES)
    expect(loadNotes(st, 'g0')).toEqual([])
    expect(loadNotes(st, `g${MAX_GAMES + 4}`)).toHaveLength(1)
  })

  it('зіпсоване сховище читається як порожнє і не заважає записові', () => {
    const st = memory()
    st.setItem('map-notes', '{зламано')
    expect(loadNotes(st, 'g')).toEqual([])
    saveNotes(st, 'g', [{ prov: 'p', text: 'x' }])
    expect(loadNotes(st, 'g')).toHaveLength(1)
    st.setItem('map-notes', JSON.stringify({ v: 1, games: { g: { at: 1, notes: [{ prov: 1 }, null, { prov: 'a', text: 'ok' }, { prov: 'a', text: 'дубль' }] } } }))
    expect(loadNotes(st, 'g')).toEqual([{ prov: 'a', text: 'ok' }])
  })

  it('збій запису (переповнене сховище) не кидає помилку', () => {
    const full = { getItem: () => null, setItem: () => { throw new Error('quota') } }
    expect(() => saveNotes(full, 'g', [{ prov: 'p', text: 'x' }])).not.toThrow()
  })
})
