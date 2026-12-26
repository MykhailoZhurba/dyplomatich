import { describe, expect, it } from 'vitest'
import { MAP_PART_BYTES, MAX_CHAT_TEXT, MAX_MAP_PARTS, MAX_MESSAGE_BYTES, MAX_ORDERS, parseAdminEdit, parseClientMsg, parseClientText, parseMapPart, parsePapers } from './protocol'
import { PRESS_PHOTOS } from './pressPhotos'

describe('розбір повідомлень клієнта', () => {
  it('draw: лише булевий vote', () => {
    expect(parseClientMsg({ t: 'draw', vote: true })).toEqual({ t: 'draw', vote: true })
    expect(parseClientMsg({ t: 'draw', vote: false })).toEqual({ t: 'draw', vote: false })
    for (const vote of ['true', 1, null, undefined]) expect(parseClientMsg({ t: 'draw', vote })).toBeNull()
  })

  it('join: прапорець spectate лише true', () => {
    const base = { t: 'join', v: 2, name: 'Глядач', password: 'pw' }
    expect(parseClientMsg({ ...base, spectate: true })).toMatchObject({ spectate: true })
    expect(parseClientMsg({ ...base, spectate: 'yes' })).not.toHaveProperty('spectate')
    expect(parseClientMsg(base)).not.toHaveProperty('spectate')
  })

  it('приймає кожен тип наказу й відкидає зайві поля', () => {
    const orders = [
      { type: 'hold', unit: 'u1', extra: 'x' },
      { type: 'move', unit: 'u1', to: 'p2', convoy: true },
      { type: 'move', unit: 'u1', to: 'p2', convoy: 'yes' },
      { type: 'relocate', unit: 'u1', to: 'p2' },
      { type: 'supportMove', unit: 'u1', target: 'u2' },
      { type: 'supportHold', unit: 'u1', target: 'u2' },
      { type: 'convoy', unit: 'f1', army: 'u2', to: 'p3' }
    ]
    expect(parseClientMsg({ t: 'orders', orders })).toEqual({
      t: 'orders',
      orders: [
        { type: 'hold', unit: 'u1' },
        { type: 'move', unit: 'u1', to: 'p2', convoy: true },
        { type: 'move', unit: 'u1', to: 'p2' },
        { type: 'relocate', unit: 'u1', to: 'p2' },
        { type: 'supportMove', unit: 'u1', target: 'u2' },
        { type: 'supportHold', unit: 'u1', target: 'u2' },
        { type: 'convoy', unit: 'f1', army: 'u2', to: 'p3' }
      ]
    })
  })

  it('один зіпсований наказ відкидає все повідомлення', () => {
    for (const bad of [
      { type: 'move', unit: 'u1' },
      { type: 'relocate', unit: 'u1', to: '' },
      { type: 'supportMove', unit: 'u1' },
      { type: 'supportHold', unit: 'u1', target: 7 },
      { type: 'convoy', unit: 'f1', army: 'u2' },
      { type: 'fly', unit: 'u1' },
      { type: 'hold', unit: 'x'.repeat(65) },
      null
    ]) {
      expect(parseClientMsg({ t: 'orders', orders: [{ type: 'hold', unit: 'u1' }, bad] }), JSON.stringify(bad)).toBeNull()
    }
  })

  it('обмежує кількість наказів і перевіряє зради', () => {
    const many = Array.from({ length: MAX_ORDERS + 1 }, () => ({ type: 'hold', unit: 'u1' }))
    expect(parseClientMsg({ t: 'orders', orders: many })).toBeNull()
    expect(parseClientMsg({ t: 'orders', orders: [], betray: 'Q' })).toBeNull()
    expect(parseClientMsg({ t: 'orders', orders: [], betray: [''] })).toBeNull()
    expect(parseClientMsg({ t: 'orders', orders: [], betray: ['Q'] })).toEqual({ t: 'orders', orders: [], betray: ['Q'] })
    expect(parseClientMsg({ t: 'orders', orders: [], betray: [] })).toEqual({ t: 'orders', orders: [] })
  })

  it('перевіряє вхід', () => {
    const ok = { t: 'join', v: 1, name: 'Піт', password: '' }
    expect(parseClientMsg(ok)).toEqual(ok)
    expect(parseClientMsg({ ...ok, token: 'abc' })).toEqual({ ...ok, token: 'abc' })
    expect(parseClientMsg({ ...ok, v: '1' })).toBeNull()
    expect(parseClientMsg({ ...ok, name: 'x'.repeat(33) })).toBeNull()
    expect(parseClientMsg({ ...ok, password: 'x'.repeat(129) })).toBeNull()
    expect(parseClientMsg({ ...ok, token: 5 })).toBeNull()
    expect(parseClientMsg({ ...ok, maps: true })).toEqual({ ...ok, maps: true })
    expect(parseClientMsg({ ...ok, maps: 'yes' })).toEqual(ok)
  })

  it('перевіряє відступ і ФОРМ', () => {
    expect(parseClientMsg({ t: 'retreats', choices: [{ unit: 'u1', to: 'p2' }] })).toEqual({ t: 'retreats', choices: [{ unit: 'u1', to: 'p2' }] })
    expect(parseClientMsg({ t: 'retreats', choices: [{ unit: 'u1' }] })).toBeNull()
    const build = { owner: 'P', at: 'p1', type: 'army' }
    expect(parseClientMsg({ t: 'form', builds: [build], disbands: ['u1'] })).toEqual({ t: 'form', builds: [build], disbands: ['u1'] })
    expect(parseClientMsg({ t: 'form', builds: [{ ...build, type: 'tank' }], disbands: [] })).toBeNull()
    expect(parseClientMsg({ t: 'form', builds: [], disbands: [3] })).toBeNull()
    expect(parseClientMsg({ t: 'form', builds: [] })).toBeNull()
  })

  it('перевіряє договори: пункти, id, межі', () => {
    const na = { t: 'nonAggression', until: 7 }
    const claim = { t: 'claim', province: 'p0', by: 'P' }
    expect(parseClientMsg({ t: 'treaty', action: 'propose', other: 'Q', clauses: [na, claim] })).toEqual({ t: 'treaty', action: 'propose', other: 'Q', clauses: [na, claim] })
    expect(parseClientMsg({ t: 'treaty', action: 'propose', other: 'Q', clauses: [{ ...na, extra: 1 }] })).toEqual({ t: 'treaty', action: 'propose', other: 'Q', clauses: [na] })
    expect(parseClientMsg({ t: 'treaty', action: 'propose', other: 'Q', clauses: [] })).toBeNull()
    expect(parseClientMsg({ t: 'treaty', action: 'propose', other: 'Q' })).toBeNull()
    expect(parseClientMsg({ t: 'treaty', action: 'propose', other: 'Q', clauses: Array(6).fill(na) })).toBeNull()
    expect(parseClientMsg({ t: 'treaty', action: 'propose', other: 'Q', clauses: [{ t: 'nonAggression', until: 1.5 }] })).toBeNull()
    expect(parseClientMsg({ t: 'treaty', action: 'propose', other: 'Q', clauses: [{ t: 'nonAggression', until: -1 }] })).toBeNull()
    expect(parseClientMsg({ t: 'treaty', action: 'propose', other: 'Q', clauses: [{ t: 'claim', province: 'p0' }] })).toBeNull()
    expect(parseClientMsg({ t: 'treaty', action: 'propose', other: 'Q', clauses: [{ t: 'war' }] })).toBeNull()
    expect(parseClientMsg({ t: 'treaty', action: 'accept', other: 'Q', id: 3 })).toEqual({ t: 'treaty', action: 'accept', other: 'Q', id: 3 })
    for (const action of ['decline', 'cancel', 'announce']) expect(parseClientMsg({ t: 'treaty', action, other: 'Q', id: 1 })).not.toBeNull()
    expect(parseClientMsg({ t: 'treaty', action: 'accept', other: 'Q' })).toBeNull()
    expect(parseClientMsg({ t: 'treaty', action: 'accept', other: 'Q', id: '3' })).toBeNull()
    expect(parseClientMsg({ t: 'treaty', action: 'accept', other: 'Q', id: 0 })).toBeNull()
    expect(parseClientMsg({ t: 'treaty', action: 'merge', other: 'Q', id: 1 })).toBeNull()
  })

  it('перевіряє союзи й чат', () => {
    expect(parseClientMsg({ t: 'ally', action: 'accept', other: 'Q' })).toEqual({ t: 'ally', action: 'accept', other: 'Q' })
    expect(parseClientMsg({ t: 'ally', action: 'merge', other: 'Q' })).toBeNull()
    expect(parseClientMsg({ t: 'chat', to: 'all', text: '  привіт  ' })).toEqual({ t: 'chat', to: 'all', text: 'привіт' })
    expect(parseClientMsg({ t: 'chat', to: 'all', text: '   ' })).toBeNull()
    expect(parseClientMsg({ t: 'chat', to: 'all', text: 'x'.repeat(MAX_CHAT_TEXT + 1) })).toBeNull()
    expect(parseClientMsg({ t: 'claim', power: '' })).toBeNull()
  })

  it('текст із сокета: завеликий чи не JSON відкидається', () => {
    expect(parseClientText('{"t":"claim","power":"P"}')).toEqual({ t: 'claim', power: 'P' })
    expect(parseClientText('{не json')).toBeNull()
    expect(parseClientText(' '.repeat(MAX_MESSAGE_BYTES + 1))).toBeNull()
  })
})

describe('розбір правки адміна', () => {
  it('приймає чотири види правок', () => {
    expect(parseAdminEdit({ t: 'move', unit: 'u1', to: 'p2' })).toEqual({ t: 'move', unit: 'u1', to: 'p2' })
    expect(parseAdminEdit({ t: 'add', owner: 'P', type: 'fleet', at: 'x/nc' })).toEqual({ t: 'add', owner: 'P', type: 'fleet', at: 'x/nc' })
    expect(parseAdminEdit({ t: 'remove', unit: 'u1' })).toEqual({ t: 'remove', unit: 'u1' })
    expect(parseAdminEdit({ t: 'owner', province: 'p1', owner: null })).toEqual({ t: 'owner', province: 'p1', owner: null })
    expect(parseAdminEdit({ t: 'owner', province: 'p1', owner: 'Q' })).toEqual({ t: 'owner', province: 'p1', owner: 'Q' })
  })
  it('відкидає сміття', () => {
    for (const x of [null, 5, [], {}, { t: 'nuke' }, { t: 'move', unit: 'u1' }, { t: 'move', unit: 'u'.repeat(65), to: 'p' },
      { t: 'add', owner: 'P', type: 'tank', at: 'p1' }, { t: 'owner', province: 'p1', owner: 5 }, { t: 'owner', province: 'p1' }, { t: 'remove', unit: '' }])
      expect(parseAdminEdit(x)).toBeNull()
  })
})

describe('передача власної карти', () => {
  const id = 'c-0123456789abcdef'
  const part = { t: 'mapPart', id, i: 0, n: 2, data: 'AAAA' }

  it('getMap без полів, зайве відкидається', () => {
    expect(parseClientMsg({ t: 'getMap', x: 1 })).toEqual({ t: 'getMap' })
  })

  it('mapPart: правильний шматок проходить', () => {
    expect(parseMapPart(part)).toEqual(part)
    expect(parseMapPart({ ...part, i: MAX_MAP_PARTS - 1, n: MAX_MAP_PARTS })).not.toBeNull()
  })

  it('mapPart: межі i і n, id, розмір і вміст base64', () => {
    expect(parseMapPart({ ...part, i: 2 })).toBeNull()
    expect(parseMapPart({ ...part, i: -1 })).toBeNull()
    expect(parseMapPart({ ...part, n: 0 })).toBeNull()
    expect(parseMapPart({ ...part, n: MAX_MAP_PARTS + 1 })).toBeNull()
    expect(parseMapPart({ ...part, i: 0.5 })).toBeNull()
    expect(parseMapPart({ ...part, id: 'europe' })).toBeNull()
    expect(parseMapPart({ ...part, id: '../../x' })).toBeNull()
    expect(parseMapPart({ ...part, data: '' })).toBeNull()
    expect(parseMapPart({ ...part, data: '<script>' })).toBeNull()
    expect(parseMapPart({ ...part, data: 'A'.repeat(Math.ceil(MAP_PART_BYTES / 3) * 4 + 4) })).toBeNull()
    expect(parseMapPart({ ...part, data: 5 })).toBeNull()
    expect(parseMapPart(null)).toBeNull()
    expect(parseMapPart({ ...part, t: 'view' })).toBeNull()
  })
})

describe('join: нікнейм', () => {
  const join = (name: string) => parseClientMsg({ t: 'join', v: 2, name, password: 'pw' })
  it('обрізає пробіли навколо імені', () => {
    expect(join('  Іван  ')).toMatchObject({ t: 'join', name: 'Іван' })
  })
  it('відкидає ім’я з самих пробілів', () => {
    expect(join('   ')).toBeNull()
  })
})

describe('гра з ведучим у протоколі', () => {
  it('join передає led лише як true', () => {
    const base = { t: 'join', v: 2, name: 'а', password: '' }
    expect(parseClientMsg({ ...base, led: true })).toMatchObject({ led: true })
    expect(parseClientMsg({ ...base, led: 'так' })).not.toHaveProperty('led')
  })

  it('газета: заголовок і текст очищені й не порожні, або відкликання', () => {
    expect(parseClientMsg({ t: 'paper', title: ' A\u0001B ', text: 'x\ny' })).toEqual({ t: 'paper', title: 'AB', text: 'x\ny' })
    expect(parseClientMsg({ t: 'paper', withdraw: true, title: 'x' })).toEqual({ t: 'paper', withdraw: true })
    for (const bad of [{ title: '', text: 'x' }, { title: 'x', text: '  ' }, { title: 'x'.repeat(81), text: 'x' }, { title: 'x', text: 'x'.repeat(1501) }, { title: 1, text: 'x' }]) {
      expect(parseClientMsg({ t: 'paper', ...bad })).toBeNull()
    }
  })

  it('фото газети: лише з добірки', () => {
    const photo = Object.keys(PRESS_PHOTOS)[0]!
    expect(parseClientMsg({ t: 'paper', title: 'A', text: 'x', photo })).toEqual({ t: 'paper', title: 'A', text: 'x', photo })
    for (const bad of ['нема', 'https://example.com/a.jpg', 'toString', 5, null]) expect(parseClientMsg({ t: 'paper', title: 'A', text: 'x', photo: bad })).toBeNull()
  })

  it('газети від хоста перевіряються за формою', () => {
    const p = { turn: 1, power: 'P', title: '', text: '', author: 'а' }
    expect(parsePapers({ t: 'papers', papers: [p], reset: true })).toEqual({ t: 'papers', papers: [p], reset: true })
    expect(parsePapers({ t: 'papers', papers: [{ ...p, turn: 'x' }] })).toBeNull()
    expect(parsePapers({ t: 'papers', papers: [{ ...p, verdict: { points: 99 } }] })).toBeNull()
    expect(parsePapers({ t: 'papers', papers: [{ ...p, photo: 5 }] })).toBeNull()
    // фото з новішої версії хоста не ламає газету: його просто не видно
    expect(parsePapers({ t: 'papers', papers: [{ ...p, photo: 'new-photo' }] })).not.toBeNull()
    expect(parsePapers({ t: 'papers', papers: 'x' })).toBeNull()
  })
})
