import { describe, expect, it } from 'vitest'
import { censor, findBanword, isNameAllowed, skeleton } from './banwords'

describe('фільтр нікнеймів', () => {
  it('ловить мат різними мовами', () => {
    for (const n of ['хуй', 'Пиздець', 'бляха-блядь', 'kurwa', 'Scheisse', 'putain', 'mierda', 'cazzo', 'caralho', 'siktir', 'FuckYou'])
      expect(findBanword(n), n).not.toBeNull()
  })

  it('ловить образи й нацистські гасла', () => {
    for (const n of ['nigger', 'n1gg3r', 'faggot', 'Sieg Heil', 'Adolf_Hitler', 'xX1488Xx', 'kkk', 'kys', 'нігер', 'хохол', 'хохли', 'укропи', 'бандерлоги'])
      expect(findBanword(n), n).not.toBeNull()
  })

  it('ловить маскування: розділювачі, повтори, цифри, латиниця замість кирилиці', () => {
    for (const n of ['f.u.c.k', 'f u c k', 'fuuuuck', 'sh1t', '$lut', 'Х у й', 'xyй', 'сyка', 'ßcheiße', 'ＦＵＣＫ'])
      expect(findBanword(n), n).not.toBeNull()
  })

  it('короткі слова ловить лише цілими', () => {
    expect(findBanword('dick')).toBe('dick')
    expect(findBanword('Big Dick')).toBe('dick')
    expect(findBanword('хер')).toBe('хер')
  })

  it('не чіпає звичайні імена й слова, де заборонене стоїть усередині', () => {
    for (const n of [
      'Піт', 'Кім', 'Олександр', 'Херсонець', 'Computer', 'Unique', 'Disputa', 'Assassin', 'Classic', 'Dickens', 'Hancock',
      'Sussex', 'Analyst', 'Grape', 'Scunthorpe', 'Nigeria', 'Lebanon', 'Tsukasa', 'Cocktail', 'Shiitake', 'Therapist', 'Хохлома', 'Педикюр', 'Мандат', 'Mr_Smith 99',
      'Кайзер Вільгельм', 'Napoleon', 'Шевченко', 'Тарас', 'Sniper_UA', 'Москаль'
    ])
      expect(findBanword(n), n).toBeNull()
  })

  it('порожнє чи лише знаки дозволене (порожнє ім’я відсікає окрема перевірка)', () => {
    expect(isNameAllowed('')).toBe(true)
    expect(isNameAllowed('...')).toBe(true)
    expect(skeleton('A.b  C')).toBe('a b c')
  })

  it('чат: заборонені слова ховаються зірочками, решта лишається', () => {
    expect(censor('йди нахуй, kurwa!')).toBe('йди ****** ******')
    expect(censor('атакую Херсон через Мадрид')).toBe('атакую Херсон через Мадрид')
    expect(censor('ти dick')).toBe('ти ****')
  })
})
