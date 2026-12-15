import { afterEach, describe, expect, it } from 'vitest'
import { defaultUnitName } from '../../core'
import { MAPS } from '../../shared/maps'
import { en } from './en'
import { fitLabel, getStreamer, powerName, provinceName, safe, setLang, setStreamer, t, tr, unitName } from './index'
import { translateMessage } from './messages'
import { uk } from './uk'

const placeholders = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort()

afterEach(() => {
  setLang('uk')
  setStreamer(false)
})

describe('режим стрімера', () => {
  it('вимкнений за замовчуванням і нічого не ховає', () => {
    expect(getStreamer()).toBe(false)
    expect(safe('ти nigga')).toBe('ти nigga')
  })

  it('увімкнений ховає образи в чаті, нікнеймах і назвах юнітів', () => {
    setStreamer(true)
    expect(safe('ти nigga')).toBe('ти *****')
    expect(safe('бляха, атакую')).toBe('бляха, атакую')
    expect(unitName({ name: 'Hitler', type: 'army', id: 'a1' })).toBe('******')
  })
})

describe('словники', () => {
  it('англійський має ті самі ключі, що й український', () => {
    expect(Object.keys(en).sort()).toEqual(Object.keys(uk).sort())
  })
  it('параметри в обох мовах збігаються й переклади не порожні', () => {
    for (const k of Object.keys(uk) as (keyof typeof uk)[]) {
      expect(placeholders(en[k]), k).toEqual(placeholders(uk[k]))
      expect(en[k].trim(), k).not.toBe('')
    }
  })
  it('англійські рядки не містять кирилиці', () => {
    for (const [k, v] of Object.entries(en)) expect(/[\u0400-\u04FF]/.test(v.replace('УКР', '')), k).toBe(false)
  })
})

describe('t()', () => {
  it('підставляє параметри й перемикає мову одразу', () => {
    expect(t('phase.turn', { turn: 3 })).toBe('Хід 3')
    setLang('en')
    expect(t('phase.turn', { turn: 3 })).toBe('Turn 3')
    setLang('uk')
    expect(t('phase.move')).toBe('ХІД')
  })
  it('зберігає вибір у localStorage', () => {
    const store = new Map<string, string>()
    ;(globalThis as { localStorage?: unknown }).localStorage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) }
    setLang('en')
    expect(store.get('lang')).toBe('en')
    delete (globalThis as { localStorage?: unknown }).localStorage
  })
})

describe('назви з даних карти', () => {
  it('кожна провінція й держава обох карт має англійську назву без кирилиці', () => {
    for (const { map, view } of Object.values(MAPS)) {
      for (const p of Object.values(map.provinces)) {
        expect(p.nameEn, p.id).toBeTruthy()
        expect(/[\u0400-\u04FF]/.test(p.nameEn!), p.id).toBe(false)
      }
      for (const [id, look] of Object.entries(view.powers)) expect(look.nameEn, id).toBeTruthy()
    }
  })
  it('в українському режимі показуються українські, в англійському англійські', () => {
    const p = MAPS['europe']!.map.provinces['paris']!
    const look = MAPS['europe']!.view.powers['GBR']
    expect(provinceName(p)).toBe('Іль-де-Франс')
    expect(powerName(look, 'GBR')).toBe('Велика Британія')
    setLang('en')
    expect(provinceName(p)).toBe('Île-de-France')
    expect(powerName(look, 'GBR')).toBe('Great Britain')
    expect(powerName(undefined, 'XXX')).toBe('XXX')
  })
  it('англійський підпис довшої назви зменшує шрифт, а коротшої стискає ширину', () => {
    setLang('en')
    expect(fitLabel({ name: 'Ааа', nameEn: 'Aaaaaa' }, 10, 30)).toEqual({ text: 'AAAAAA', fs: 5, tl: 30 })
    expect(fitLabel({ name: 'Аааааа', nameEn: 'Aaa' }, 10, 30)).toEqual({ text: 'AAA', fs: 10, tl: 15 })
  })
})

describe('імена юнітів', () => {
  it('типові українські імена в англійському режимі стають порядковими', () => {
    const army = { id: 'u1', type: 'army' as const, name: defaultUnitName('army', 1) }
    const fleet = { id: 'u2', type: 'fleet' as const, name: defaultUnitName('fleet', 12) }
    const late = { id: 'u3', type: 'army' as const, name: defaultUnitName('army', 31) }
    expect(unitName(army)).toBe('Перша армія')
    setLang('en')
    expect(unitName(army)).toBe('1st Army')
    expect(unitName(fleet)).toBe('12th Fleet')
    expect(unitName(late)).toBe('31st Army')
    expect(unitName({ id: 'u4', type: 'fleet', name: 'Чорна перлина' })).toBe('Чорна перлина')
    expect(unitName({ id: 'u5', type: 'fleet', name: '' })).toBe('Fleet u5')
  })
})

describe('повідомлення рушія й хоста', () => {
  it('відомі рядки перекладаються з параметрами, невідомі лишаються', () => {
    expect(translateMessage('Неправильний пароль гри')).toBe('Wrong game password')
    expect(translateMessage('Хід 4: рухнулось 3, вибито 1')).toBe('Turn 4: 3 moved, 1 dislodged')
    expect(translateMessage('Сусідство a-b несиметричне')).toBe('Adjacency a-b is not symmetric')
    expect(translateMessage('Щось невідоме')).toBe('Щось невідоме')
  })
  it('tr() працює лише в англійському режимі', () => {
    expect(tr('Гра заповнена')).toBe('Гра заповнена')
    setLang('en')
    expect(tr('Гра заповнена')).toBe('The game is full')
  })
})
