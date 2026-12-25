import { describe, expect, it } from 'vitest'
import {
  cleanText, DECAY_DEFAULT, newPress, PAPERS_CAP, parseVerdict, publicPaper, publish, reviewPaper, rollbackPress, sanitizePress, setDecay,
  setStability, STABILITY_START, submitPaper, withdrawPaper, type Paper, type PressState
} from './press'
import { PRESS_PHOTOS } from './pressPhotos'

const paper = (power: string, turn = 1, text = 'Текст'): Paper => ({ turn, power, title: 'Заголовок', text, author: 'Кіра' })
const start = () => newPress(['P', 'Q'])
const PHOTO = Object.keys(PRESS_PHOTOS)[0]!

describe('чернетки газет', () => {
  it('новий стан дає кожній державі стабільність 50 і не міняється на місці', () => {
    const press = start()
    const next = submitPaper(press, paper('P'))
    expect(press).toEqual({ decay: DECAY_DEFAULT, stability: { P: STABILITY_START, Q: STABILITY_START }, drafts: [], published: [], starts: {} })
    expect(next.drafts).toEqual([paper('P')])
  })

  it('заміна тексту скидає оцінку, а той самий текст її зберігає', () => {
    const rated = reviewPaper(submitPaper(start(), paper('P')), 'P', { points: 7 })
    expect(submitPaper(rated, paper('P')).drafts).toEqual([{ ...paper('P'), verdict: { points: 7 } }])
    expect(submitPaper(rated, paper('P', 1, 'Інший')).drafts).toEqual([paper('P', 1, 'Інший')])
    expect(submitPaper(rated, { ...paper('P'), title: 'Інший' }).drafts[0]?.verdict).toBeUndefined()
    expect(submitPaper(rated, { ...paper('P'), photo: PHOTO }).drafts[0]?.verdict).toBeUndefined()
    // оцінку від автора не приймаємо
    expect(submitPaper(start(), { ...paper('P'), verdict: { points: 20 } }).drafts[0]?.verdict).toBeUndefined()
  })

  it('газету можна забрати, а оцінити неіснуючу не можна', () => {
    const press = submitPaper(start(), paper('P'))
    expect(withdrawPaper(press, 'P').drafts).toEqual([])
    expect(() => reviewPaper(press, 'Q', { points: 1 })).toThrow('Газети немає')
    expect(reviewPaper(reviewPaper(press, 'P', { points: 3 }), 'P', null).drafts).toEqual([paper('P')])
  })
})

describe('стабільність', () => {
  it('приймає лише цілі числа в межах', () => {
    expect(setStability(start(), 'P', 0).stability['P']).toBe(0)
    for (const bad of [-1, 101, 1.5, NaN]) expect(() => setStability(start(), 'P', bad)).toThrow('Стабільність: ціле число від 0 до 100')
    expect(setDecay(start(), 20).decay).toBe(20)
    for (const bad of [-1, 21, 0.5]) expect(() => setDecay(start(), bad)).toThrow()
  })

  it('вихід газет віднімає зменшення, додає бали й обрізає за межами', () => {
    let press = setStability(start(), 'Q', 2)
    press = reviewPaper(submitPaper(press, paper('P')), 'P', { points: 20, hidden: true })
    const out = publish(press, 1, ['P', 'Q'])
    expect(out.stability).toEqual({ P: 65, Q: 0 })
    expect(out.drafts).toEqual([])
    expect(out.published).toEqual([{ ...paper('P'), verdict: { points: 20, hidden: true } }])
    expect(out.starts[1]).toEqual({ P: 50, Q: 2 })
    expect(publish(setStability(press, 'P', 100), 1, ['P']).stability['P']).toBe(100)
    // неактивна держава не міняється
    expect(publish(start(), 1, ['P']).stability).toEqual({ P: 45, Q: 50 })
  })

  it('надрукованих газет не більше ліміту, новіші в кінці', () => {
    const press: PressState = { ...submitPaper(start(), paper('P', 9)), published: Array.from({ length: PAPERS_CAP }, () => paper('Q', 1)) }
    const out = publish(press, 9, ['P'])
    expect(out.published).toHaveLength(PAPERS_CAP)
    expect(out.published.at(-1)).toEqual(paper('P', 9))
  })
})

describe('відкат', () => {
  const two = () => {
    let press = reviewPaper(submitPaper(start(), paper('P', 1)), 'P', { points: 10 })
    press = publish(press, 1, ['P', 'Q'])
    press = publish(submitPaper(press, paper('Q', 2)), 2, ['P', 'Q'])
    return press
  }

  it('до фази ХІД повертає газети цього ходу в чернетки разом з оцінками', () => {
    const back = rollbackPress(two(), 1, 'move')
    expect(back.stability).toEqual({ P: 50, Q: 50 })
    expect(back.published).toEqual([])
    expect(back.drafts).toEqual([{ ...paper('P', 1), verdict: { points: 10 } }])
    expect(back.starts).toEqual({})
  })

  it('до фази після ХОДУ газети цього ходу лишаються надрукованими', () => {
    const back = rollbackPress(two(), 1, 'paint')
    expect(back.stability).toEqual({ P: 55, Q: 45 })
    expect(back.published.map((p) => p.turn)).toEqual([1])
    expect(back.drafts).toEqual([paper('Q', 2)])
    expect(Object.keys(back.starts)).toEqual(['1'])
  })

  it('без виходу газет після точки відкату нічого не міняє', () => {
    const press = submitPaper(two(), paper('P', 3))
    expect(rollbackPress(press, 3, 'move')).toBe(press)
    expect(rollbackPress(press, 2, 'form')).toBe(press)
  })
})

describe('перевірка даних', () => {
  it('прихована газета втрачає заголовок, текст і фото, а оцінка лишається', () => {
    const hidden: Paper = { ...paper('P'), verdict: { points: 1, hidden: true, note: 'ні' } }
    expect(publicPaper({ ...hidden, photo: PHOTO })).toEqual({ ...hidden, title: '', text: '' })
    expect(publicPaper({ ...paper('P'), photo: PHOTO })).toEqual({ ...paper('P'), photo: PHOTO })
  })

  it('оцінка: бали 0..20, нотатка обрізається від пробілів і не довша за 300', () => {
    expect(parseVerdict({ points: 5, note: '  добре ', hidden: false, x: 1 })).toEqual({ points: 5, note: 'добре' })
    for (const bad of [null, {}, { points: 21 }, { points: -1 }, { points: 1.5 }, { points: 1, note: 'я'.repeat(301) }, { points: 1, note: 2 }, { points: 1, hidden: 'так' }]) expect(parseVerdict(bad)).toBeNull()
  })

  it('текст очищається від керівних символів, переноси лишаються лише в тексті', () => {
    expect(cleanText('  а\u0007б\r\nв\t ', 10, true)).toBe('аб\nв')
    expect(cleanText('а\nб', 10)).toBe('аб')
    expect(cleanText('   ', 10)).toBeNull()
    expect(cleanText('абв', 2)).toBeNull()
  })

  it('зламане збереження дає новий стан, а зайве й завелике виправляється', () => {
    expect(sanitizePress(undefined, ['P', 'Q'])).toEqual(start())
    expect(sanitizePress({ decay: 1 }, ['P', 'Q'])).toEqual(start())
    const press = sanitizePress(
      {
        decay: 99,
        stability: { P: 500, X: 3 },
        drafts: [paper('P'), { ...paper('P'), text: 'я'.repeat(2000), verdict: { points: 90 } }, paper('X'), 5],
        published: [{ ...paper('Q'), title: 7 }, paper('Q')],
        starts: { '1': { P: -4 }, nope: {} }
      },
      ['P', 'Q']
    )
    expect(press.decay).toBe(20)
    expect(press.stability).toEqual({ P: 100, Q: 50 })
    expect(press.drafts).toEqual([{ ...paper('P'), text: 'я'.repeat(1500), verdict: { points: 20 } }])
    expect(press.published).toEqual([paper('Q')])
    expect(press.starts).toEqual({ 1: { P: 0, Q: 50 } })
    const good = publish(submitPaper(start(), { ...paper('P'), photo: PHOTO }), 1, ['P'])
    expect(good.published[0]?.photo).toBe(PHOTO)
    expect(sanitizePress(structuredClone(good), ['P', 'Q'])).toEqual(good)
    expect(sanitizePress({ ...start(), drafts: [{ ...paper('P'), photo: '../нема' }] }, ['P', 'Q']).drafts).toEqual([paper('P')])
  })
})
