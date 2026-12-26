import { describe, expect, it } from 'vitest'
import type { Paper } from '../../shared/press'
import { PRESS_PHOTOS } from '../../shared/pressPhotos'
import { photoOrder } from './photos'
import {
  addPapers, canForce, canHandIn, editDraft, EMPTY_PAPERS, hasUnread, issueOf, issueTurns, settleDraft, shownText, stabilityRows, unratedPowers
} from './pressModel'

const paper = (turn: number, power: string, extra: Partial<Paper> = {}): Paper => ({ turn, power, title: 'Заголовок', text: 'Текст', author: 'Петро', ...extra })
const mine = { title: 'Заголовок', text: 'Текст' }

describe('газети: історія й непрочитане', () => {
  it('історія при вході вважається прочитаною, нові газети непрочитаними', () => {
    const joined = addPapers(EMPTY_PAPERS, { papers: [paper(1, 'FRA')], reset: true })
    expect(hasUnread(joined)).toBe(false)
    const next = addPapers(joined, { papers: [paper(3, 'FRA')] })
    expect(hasUnread(next)).toBe(true)
    expect(issueTurns(next.papers)).toEqual([1, 3])
  })

  it('довга історія з кількох порцій теж прочитана', () => {
    const full = Array.from({ length: 10 }, (_, i) => paper(1, `P${i}`))
    const first = addPapers(EMPTY_PAPERS, { papers: full, reset: true })
    const rest = addPapers(first, { papers: [paper(3, 'FRA')], old: true })
    expect(hasUnread(rest)).toBe(false)
    expect(hasUnread(addPapers(rest, { papers: [paper(5, 'FRA')] }))).toBe(true)
  })

  it('reset замінює газети (відкат)', () => {
    const a = addPapers(EMPTY_PAPERS, { papers: [paper(1, 'FRA'), paper(3, 'FRA')], reset: true })
    expect(addPapers(a, { papers: [paper(1, 'FRA')], reset: true }).papers).toHaveLength(1)
  })

  it('випуск упорядкований як держави карти', () => {
    const papers = [paper(1, 'RUS'), paper(1, 'FRA'), paper(3, 'FRA')]
    expect(issueOf(papers, 1, ['FRA', 'RUS']).map((p) => p.power)).toEqual(['FRA', 'RUS'])
  })
})

describe('чернетка газети', () => {
  it('без правок показує здану газету, зокрема товариша', () => {
    expect(shownText(null, 'FRA', mine)).toEqual(mine)
    expect(shownText(null, 'FRA', undefined)).toEqual({ title: '', text: '' })
  })

  it('правки іншої держави не показуються', () => {
    expect(shownText({ power: 'GER', title: 'x', text: 'y' }, 'FRA', mine)).toEqual(mine)
  })

  it('правка, що збігається зі зданим, не тримається', () => {
    expect(editDraft({ power: 'FRA', ...mine }, mine)).toBeNull()
    expect(editDraft({ power: 'FRA', title: '', text: '' }, undefined)).toBeNull()
    expect(editDraft({ power: 'FRA', title: 'Нове', text: '' }, undefined)).not.toBeNull()
  })

  it('після здачі чернетка забувається, навіть із зайвими пробілами', () => {
    const draft = { power: 'FRA', title: ' Заголовок ', text: 'Текст\r\n' }
    expect(settleDraft(draft, mine)).toBeNull()
    expect(settleDraft(draft, undefined)).toBe(draft)
    expect(settleDraft(draft, { title: 'Інше', text: 'Текст' })).toBe(draft)
  })

  it('здати можна лише заповнену й змінену газету', () => {
    expect(canHandIn(mine, undefined)).toBe(true)
    expect(canHandIn(mine, mine)).toBe(false)
    expect(canHandIn({ title: ' ', text: 'Текст' }, undefined)).toBe(false)
  })
})

describe('фото газети', () => {
  const photo = Object.keys(PRESS_PHOTOS)[0]!

  it('саме лише інше фото вже є правкою, яку можна здати', () => {
    expect(editDraft({ power: 'FRA', ...mine, photo }, mine)).not.toBeNull()
    expect(editDraft({ power: 'FRA', ...mine, photo: undefined }, mine)).toBeNull()
    expect(editDraft({ power: 'FRA', title: '', text: '', photo }, undefined)).not.toBeNull()
    expect(canHandIn({ ...mine, photo }, mine)).toBe(true)
    expect(canHandIn({ ...mine, photo }, { ...mine, photo })).toBe(false)
    const draft = { power: 'FRA', ...mine, photo }
    expect(settleDraft(draft, mine)).toBe(draft)
    expect(settleDraft(draft, { ...mine, photo })).toBeNull()
  })

  it('пропонує кожне фото один раз, свої через одне', () => {
    const own = Object.values(PRESS_PHOTOS).filter((p) => p === 'FRA').length
    const order = photoOrder('FRA')
    expect([...order].sort()).toEqual(Object.keys(PRESS_PHOTOS).sort())
    expect(order.slice(0, own * 2).map((id) => PRESS_PHOTOS[id] === 'FRA')).toEqual(Array.from({ length: own * 2 }, (_, i) => i % 2 === 0))
  })

  it('порядок залежить від випадку, а держава власної карти теж бачить усі', () => {
    expect(photoOrder('FRA', () => 0)).not.toEqual(photoOrder('FRA', () => 0.99))
    expect(photoOrder('m1')).toHaveLength(Object.keys(PRESS_PHOTOS).length)
  })
})

describe('ведучий', () => {
  it('знаходить газети без оцінки', () => {
    expect(unratedPowers([paper(1, 'FRA'), paper(1, 'GER', { verdict: { points: 0 } })])).toEqual(['FRA'])
  })

  it('своя держава перша в стабільності', () => {
    expect(stabilityRows(['FRA', 'GER', 'RUS'], { FRA: 1, GER: 2 }, 'GER')).toEqual([{ power: 'GER', value: 2 }, { power: 'FRA', value: 1 }])
  })

  it('подвійний клік не рахує ту саму й наступну фазу', () => {
    expect(canForce(null, '1-move', 0)).toBe(true)
    const guard = { key: '1-move', at: 1000 }
    expect(canForce(guard, '1-move', 5000)).toBe(false)
    expect(canForce(guard, '1-paint', 1100)).toBe(false)
    expect(canForce(guard, '3-move', 2000)).toBe(true)
  })
})
