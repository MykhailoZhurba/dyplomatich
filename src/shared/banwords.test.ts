import { describe, expect, it } from 'vitest'
import { censor, findBanword, skeleton } from './banwords'

describe('фільтр режиму стрімера', () => {
  it('ловить образи, за які карають платформи, різними мовами', () => {
    for (const n of ['nigger', 'faggot', 'tranny', 'retard', 'Підор', 'хохол', 'хохли', 'укропи', 'бандерлоги', 'жид', 'Schwuchtel', 'maricon', 'orospu'])
      expect(findBanword(n), n).not.toBeNull()
  })

  it('ловить сексуальний контент, нацистські гасла й заклики до самогубства', () => {
    for (const n of ['pornhub', 'blowjob', 'Sieg Heil', 'Adolf_Hitler', 'xX1488Xx', 'kkk', 'kys', 'KillYourself'])
      expect(findBanword(n), n).not.toBeNull()
  })

  it('ловить маскування: розділювачі, повтори, цифри, латиниця замість кирилиці', () => {
    for (const n of ['n.i.g.g.a', 'n i g g e r', 'niiiigger', 'n1gg3r', 'f4ggot', 'пiдор', 'ＮＩＧＧＡ'])
      expect(findBanword(n), n).not.toBeNull()
  })

  it('звичайний мат не чіпає: платформи його дозволяють', () => {
    for (const n of ['fuck', 'shit', 'хуй', 'блядь', 'сука', 'kurwa', 'Scheisse', 'merde', 'cazzo', 'mierda', 'caralho'])
      expect(findBanword(n), n).toBeNull()
  })

  it('короткі слова ловить лише цілими', () => {
    expect(findBanword('Big Dick')).toBe('dick')
    for (const n of ['Dickens', 'Hancock', 'Computer', 'Disputa', 'Sussex', 'Analyst', 'Grape', 'Pussycat', 'Педикюр'])
      expect(findBanword(n), n).toBeNull()
  })

  it('не чіпає звичайні імена й слова, де корінь стоїть усередині', () => {
    for (const n of ['Піт', 'Олександр', 'Херсонець', 'Nigeria', 'Therapist', 'Хохлома', 'Шевченко', 'Sniper_UA', 'Москаль', 'Кайзер Вільгельм'])
      expect(findBanword(n), n).toBeNull()
  })

  it('censor ховає заборонені слова зірочками, решта лишається', () => {
    expect(censor('ти nigga, kys!')).toBe('ти ****** ****')
    expect(censor('атакую Херсон, бляха')).toBe('атакую Херсон, бляха')
    expect(skeleton('A.b  C')).toBe('a b c')
  })
})
