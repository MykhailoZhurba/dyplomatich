import { describe, expect, it } from 'vitest'
import { isTraceDoc } from './draftCheck'
import { loadDraft, saveDraft } from './traceDraft'
import { newTraceDoc } from './traceState'

const good = {
  ...newTraceDoc(1700, 900),
  sensitivity: 0.5,
  minArea: 400,
  strokes: [{ kind: 'wall', width: 3, pts: [[0, 0], [10, 10]] }],
  marks: [{ at: [5, 5], name: 'Крим', unit: 'army' }, { at: [9, 9], impassable: true }],
  joins: [[[1, 1], [2, 2]]]
}

describe('збережена чернетка', () => {
  it('справна проходить перевірку', () => {
    expect(isTraceDoc(good)).toBe(true)
  })

  it.each([
    ['інша версія', { v: 2 }],
    ['розмір більший за полотно', { width: 5000 }],
    ['дробовий розмір', { height: 900.5 }],
    ['чутливість поза межами', { sensitivity: 2 }],
    ['найменша ділянка без числа', { minArea: 'x' }],
    ['нескінченна точка', { strokes: [{ kind: 'wall', width: 3, pts: [[Infinity, 0]] }] }],
    ['штрих без точок', { strokes: [{ kind: 'wall', width: 3, pts: [] }] }],
    ['задовга назва', { marks: [{ at: [1, 1], name: 'я'.repeat(200) }] }],
    ['непрохідність не прапорцем', { marks: [{ at: [1, 1], impassable: 'yes' }] }],
    ['пара з однієї точки', { joins: [[[1, 1]]] }],
    ['одна держава', { powers: good.powers.slice(1) }],
    ['колір не кольором', { powers: [good.powers[0], { id: 'P2', name: 'x', color: 'red' }] }]
  ])('зіпсована відкидається: %s', (_, patch) => {
    expect(isTraceDoc({ ...good, ...patch })).toBe(false)
  })

  it('без IndexedDB каже, що не зберегла, але пам’ятає до закриття', async () => {
    const draft = { doc: newTraceDoc(300, 200), picture: new Blob() }
    expect(await saveDraft(draft)).toBe(false)
    expect(await loadDraft()).toBe(draft)
  })
})
