import { describe, expect, it } from 'vitest'
import { MAX_CHAT_TEXT, MAX_MESSAGE_BYTES, MAX_ORDERS, parseAdminEdit, parseClientMsg, parseClientText } from './protocol'

describe('розбір повідомлень клієнта', () => {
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
