import { describe, expect, it } from 'vitest'
import { PROTOCOL_VERSION, decodeInvite, encodeInvite, parseClientMsg, type HostMsg, type PlayerView } from '../shared/protocol'
import { stateWith, testMap } from '../core/testkit'
import { GameHost, type Conn } from './host'

class FakeConn implements Conn {
  ip?: string
  msgs: HostMsg[] = []
  send(m: HostMsg): void {
    this.msgs.push(m)
  }
  get view(): PlayerView {
    return [...this.msgs].reverse().find((m): m is Extract<HostMsg, { t: 'view' }> => m.t === 'view')!.view
  }
  get lastError(): Extract<HostMsg, { t: 'error' }> | undefined {
    return [...this.msgs].reverse().find((m): m is Extract<HostMsg, { t: 'error' }> => m.t === 'error')
  }
}

const join = (host: GameHost, name: string, power?: string, extra: object = {}) => {
  const c = new FakeConn()
  host.handle(c, { t: 'join', v: PROTOCOL_VERSION, name, password: 'pw', ...extra })
  if (power) host.handle(c, { t: 'claim', power })
  return c
}

const setup = () => {
  const host = new GameHost({ map: testMap, password: 'pw', rng: () => 0 })
  const p = join(host, 'Піт', 'P')
  const q = join(host, 'Кім', 'Q')
  return { host, p, q }
}

describe('знімок для звіту про помилку', () => {
  it('має накази всіх, але без пароля, токенів і чату', () => {
    const host = new GameHost({ map: testMap, password: 'sEcr3t-pw-99', rng: () => 0 })
    const p = join(host, 'Піт', 'P', { password: 'sEcr3t-pw-99' })
    const q = join(host, 'Кім', 'Q', { password: 'sEcr3t-pw-99' })
    host.start()
    const qUnit = host.state.units.find((u) => u.owner === 'Q')!
    host.handle(q, { t: 'orders', orders: [{ type: 'hold', unit: qUnit.id }] })
    host.handle(p, { t: 'chat', to: 'all', text: 'ТАЄМНИЙ-ЧАТ' })
    const tokens = host.snapshot().players.map((x) => x.token)
    expect(tokens).toHaveLength(2)
    const d = host.debugSnapshot()
    const json = JSON.stringify(d)
    expect(json).not.toContain('sEcr3t-pw-99')
    for (const tk of tokens) expect(json).not.toContain(tk)
    expect(json).not.toContain('ТАЄМНИЙ-ЧАТ')
    expect(d.orders.orders.find(([pw]) => pw === 'Q')?.[1]).toHaveLength(1)
    expect(d.players.map((x) => x.name)).toEqual(['Піт', 'Кім'])
    expect(d.log.length).toBeLessThanOrEqual(50)
  })
})

describe('зміна нікнейма', () => {
  it('гравець змінює своє ім\u2019я, і всі бачать нове', () => {
    const { host, p, q } = setup()
    host.handle(p, { t: 'setName', name: 'Новий' })
    expect(q.view.players.find((x) => x.id === p.view.you)?.name).toBe('Новий')
    expect(parseClientMsg({ t: 'setName', name: '   ' })).toBeNull()
    expect(parseClientMsg({ t: 'setName', name: 'я'.repeat(33) })).toBeNull()
  })
})

describe('приєднання', () => {
  it('неправильний пароль і версія відхиляються', () => {
    const host = new GameHost({ map: testMap, password: 'pw' })
    const a = new FakeConn()
    host.handle(a, { t: 'join', v: PROTOCOL_VERSION, name: 'x', password: 'bad' })
    expect(a.lastError?.code).toBe('bad_password')
    const b = new FakeConn()
    host.handle(b, { t: 'join', v: 999, name: 'x', password: 'pw' })
    expect(b.lastError?.code).toBe('bad_version')
  })

  it('без приєднання нічого не можна', () => {
    const host = new GameHost({ map: testMap, password: 'pw' })
    const c = new FakeConn()
    host.handle(c, { t: 'claim', power: 'P' })
    expect(c.lastError?.code).toBe('not_joined')
  })

  it('державу не можна зайняти двічі, а після старту змінити', () => {
    const { host, q } = setup()
    const c = join(host, 'Третій', 'P')
    expect(c.lastError?.message).toMatch(/зайнято/)
    host.start()
    host.handle(q, { t: 'claim', power: 'R' })
    expect(q.lastError?.message).toMatch(/розпочато/)
  })

  it('повторне підключення з токеном повертає того самого гравця з державою', () => {
    const { host, p } = setup()
    const token = (p.msgs.find((m) => m.t === 'welcome') as Extract<HostMsg, { t: 'welcome' }>).token
    const again = join(host, 'Піт', undefined, { token })
    expect(again.view.you).toBe(p.view.you)
    expect(again.view.yourPower).toBe('P')
  })

  it('після 10 невдалих паролів з однієї адреси вхід блокується на хвилину', () => {
    let now = 0
    const host = new GameHost({ map: testMap, password: 'pw', now: () => now })
    const attempt = (password: string) => {
      const c = new FakeConn()
      c.ip = '198.51.100.1'
      host.handle(c, { t: 'join', v: PROTOCOL_VERSION, name: 'x', password })
      return c
    }
    for (let i = 0; i < 10; i++) attempt('bad')
    expect(attempt('pw').lastError?.message).toMatch(/Забагато/)
    now += 60_000
    expect(attempt('pw').lastError).toBeUndefined()
  })

  it('сміттєві повідомлення відхиляються', () => {
    const { host, p } = setup()
    host.handle(p, { t: 'orders', orders: [{ type: 'move' }] })
    expect(p.lastError?.code).toBe('bad_message')
    expect(parseClientMsg({ t: 'nope' })).toBeNull()
    expect(parseClientMsg('x')).toBeNull()
  })
})

describe('накази й фази', () => {
  const move = (unit: string, to: string) => ({ type: 'move', unit, to })

  it('чужих наказів не видно, адмін їх бачить', () => {
    const { host, p, q } = setup()
    host.start()
    host.handle(p, { t: 'orders', orders: [move('u1', 'p0')] })
    expect(p.view.myOrders).toHaveLength(1)
    expect(JSON.stringify(q.view)).not.toContain('"type":"move"')
    expect(q.view.myOrders).toEqual([])
    expect(q.view.submitted).toEqual(['P'])
    expect(host.adminOrders().orders[0]?.[0]).toBe('P')
  })

  it('коли всі здали, хід рахується сам і ПОФАРБУВАННЯ проходить саме', () => {
    const { host, p, q } = setup()
    host.start()
    host.handle(p, { t: 'orders', orders: [move('u1', 'p0')] })
    host.handle(q, { t: 'orders', orders: [] })
    const s = p.view.state
    expect(s.units.find((u) => u.id === 'u1')?.at).toBe('p0')
    expect(s.turn).toBe(2)
    expect(s.phase).toBe('move')
  })

  it('накази чужих юнітів ігноруються', () => {
    const { host, p, q } = setup()
    host.start()
    host.handle(q, { t: 'orders', orders: [move('u1', 'p0')] })
    expect(host.adminOrders().orders[0]?.[1]).toEqual([])
    host.handle(p, { t: 'orders', orders: [] })
    expect(q.view.state.units.find((u) => u.id === 'u1')?.at).toBe('p1')
  })

  it('адмін може порахувати хід примусово, коли хтось не здав', () => {
    const { host, p, q } = setup()
    host.start()
    host.handle(p, { t: 'orders', orders: [move('u1', 'p0')] })
    expect(q.view.state.turn).toBe(1)
    host.forceResolve()
    expect(q.view.state.units.find((u) => u.id === 'u1')?.at).toBe('p0')
    expect(q.view.state.turn).toBe(2)
  })

  it('до старту накази не приймаються', () => {
    const { host, p } = setup()
    host.handle(p, { t: 'orders', orders: [] })
    expect(p.lastError?.message).toMatch(/не розпочато/)
  })

  it('держава без гравця не блокує хід', () => {
    const host = new GameHost({ map: testMap, password: 'pw' })
    const p = join(host, 'Соло', 'P')
    host.start()
    host.handle(p, { t: 'orders', orders: [] })
    expect(p.view.state.turn).toBe(2)
  })
})

describe('союзи по мережі', () => {
  it('таємний союз бачать лише учасники, поки його не оголосять', () => {
    const host = new GameHost({ map: testMap, password: 'pw' })
    const p = join(host, 'A', 'P')
    const q = join(host, 'B', 'Q')
    const r = join(host, 'C', 'R')
    host.start()
    host.handle(p, { t: 'ally', action: 'propose', other: 'Q' })
    expect(q.view.state.proposals).toHaveLength(1)
    expect(r.view.state.proposals).toEqual([])
    host.handle(q, { t: 'ally', action: 'accept', other: 'P' })
    expect(p.view.state.alliances).toHaveLength(1)
    expect(r.view.state.alliances).toEqual([])
    host.handle(p, { t: 'ally', action: 'announce', other: 'Q' })
    expect(r.view.state.alliances).toHaveLength(1)
    host.handle(r, { t: 'ally', action: 'break', other: 'P' })
    expect(r.view.state.alliances).toHaveLength(1)
    host.handle(q, { t: 'ally', action: 'break', other: 'P' })
    expect(r.view.state.alliances).toEqual([])
  })

  it('прийняти неіснуючу пропозицію не вдається', () => {
    const { host, q } = setup()
    host.start()
    host.handle(q, { t: 'ally', action: 'accept', other: 'P' })
    expect(q.lastError?.code).toBe('not_allowed')
  })
})

describe('зрада по мережі', () => {
  it('зрада прихована до розрахунку, діє у хід і не викриває таємний союз у журналі', () => {
    const host = new GameHost({ map: testMap, password: 'pw' })
    const p = join(host, 'A', 'P')
    const q = join(host, 'B', 'Q')
    const r = join(host, 'C', 'R')
    host.start()
    host.handle(p, { t: 'ally', action: 'propose', other: 'Q' })
    host.handle(q, { t: 'ally', action: 'accept', other: 'P' })
    host.handle(p, { t: 'orders', orders: [], betray: ['Q'] })
    expect(p.view.myBetray).toEqual(['Q'])
    expect(q.view.myBetray).toEqual([])
    expect(q.view.state.alliances).toHaveLength(1) // Q ще не знає
    host.handle(q, { t: 'orders', orders: [] })
    host.handle(r, { t: 'orders', orders: [] })
    expect(q.view.state.alliances).toEqual([])
    expect(r.view.log.join(' ')).not.toContain('розірвано')
  })
})

describe('запис партії для статистики', () => {
  const play = () => {
    const host = new GameHost({ map: testMap, mapId: 'demo', password: 'pw', view: undefined })
    const p = join(host, 'Аліса', 'P')
    const q = join(host, 'Боб', 'Q')
    host.setBot('R', 'hard')
    host.start()
    host.handle(p, { t: 'ally', action: 'propose', other: 'Q' })
    host.handle(q, { t: 'ally', action: 'accept', other: 'P' })
    host.handle(p, { t: 'orders', orders: [], betray: ['Q'] })
    host.handle(q, { t: 'orders', orders: [] })
    return host
  }

  it('до перемоги запису нема', () => {
    expect(play().gameRecord('slot', 1)).toBeNull()
  })

  it('після перемоги: хто що тримав, переможці й зрада', () => {
    const host = play()
    host.setState({ ...host.state, winners: ['P'], eliminated: ['Q'] })
    const rec = host.gameRecord('slot', 123)!
    expect(rec).toMatchObject({ id: 'slot', endedAt: 123, mode: 'net', mapId: 'demo', winners: ['P'], drawn: false })
    expect(rec.powers.map((x) => [x.power, x.holder])).toEqual([
      ['P', { kind: 'human', name: 'Аліса' }],
      ['Q', { kind: 'human', name: 'Боб' }],
      ['R', { kind: 'bot', level: 'hard' }]
    ])
    expect(rec.powers.find((x) => x.power === 'P')!.betrayals).toBe(1)
    expect(rec.powers.find((x) => x.power === 'Q')!.betrayals).toBe(0)
  })

  it('лічильник зрад переживає збереження', () => {
    const host = play()
    const again = GameHost.restore(JSON.parse(JSON.stringify(host.snapshot())), { map: testMap })
    again.state = { ...again.state, winners: ['P'] }
    expect(again.gameRecord('slot', 1)!.powers.find((x) => x.power === 'P')!.betrayals).toBe(1)
  })

  it('зіпсований лічильник зі збереження відкидається', () => {
    const save = { ...play().snapshot(), betrayals: { P: -5, Q: 'x', Z: 3 } as unknown as Record<string, number> }
    const again = GameHost.restore(save, { map: testMap })
    again.state = { ...again.state, winners: ['P'] }
    expect(again.gameRecord('slot', 1)!.powers.every((x) => x.betrayals === 0)).toBe(true)
  })
})

describe('код запрошення', () => {
  it('кодується й розкодовується', () => {
    const i = { host: '203.0.113.7', port: 7777, password: 'таємниця' }
    expect(decodeInvite(encodeInvite(i))).toEqual(i)
  })
  it('сміття не проходить', () => {
    expect(decodeInvite('abc')).toBeNull()
    expect(decodeInvite('DYP1-!!!')).toBeNull()
    expect(decodeInvite(encodeInvite({ host: 'h', port: 70000, password: '' }))).toBeNull()
  })
})

describe('захист хоста', () => {
  it('повторний join з того самого каналу відхиляється', () => {
    const host = new GameHost({ map: testMap, password: 'pw' })
    const c = join(host, 'a')
    host.handle(c, { t: 'join', v: PROTOCOL_VERSION, name: 'b', password: 'pw' })
    expect(c.lastError?.code).toBe('not_allowed')
    expect(host.hasJoined(c)).toBe(true)
  })

  it('підбір пароля з однієї адреси блокується', () => {
    const host = new GameHost({ map: testMap, password: 'pw' })
    const c = new FakeConn()
    c.ip = '1.2.3.4'
    for (let i = 0; i < 10; i++) host.handle(c, { t: 'join', v: PROTOCOL_VERSION, name: 'x', password: 'bad' + i })
    host.handle(c, { t: 'join', v: PROTOCOL_VERSION, name: 'x', password: 'pw' })
    expect(c.lastError?.message).toContain('Забагато')
    expect(host.hasJoined(c)).toBe(false)
  })

  it('союз із неіснуючою державою не створює пропозицій', () => {
    const { host, p } = setup()
    host.start()
    host.handle(p, { t: 'ally', action: 'propose', other: 'Nobody' })
    expect(p.lastError?.code).toBe('not_allowed')
    expect(host.state.proposals).toEqual([])
  })
})

describe('чат', () => {
  const chats = (c: FakeConn) => c.msgs.flatMap((m) => (m.t === 'chat' ? m.messages : []))
  const texts = (c: FakeConn) => chats(c).map((m) => m.text)
  const three = () => {
    let t = 1_000
    const host = new GameHost({ map: testMap, password: 'pw', now: () => t })
    const a = join(host, 'A', 'P')
    const b = join(host, 'B', 'Q')
    const c = join(host, 'C', 'R')
    return { host, a, b, c, tick: (ms: number) => (t += ms) }
  }

  it('приватне повідомлення бачать лише відправник і отримувач', () => {
    const { host, a, b, c } = three()
    host.handle(a, { t: 'chat', to: 'Q', text: ' привіт ' })
    expect(texts(a)).toEqual(['привіт'])
    expect(texts(b)).toEqual(['привіт'])
    expect(chats(c)).toEqual([])
    expect(JSON.stringify(c.msgs)).not.toContain('привіт')
    expect(chats(a)[0]).toMatchObject({ from: 'P', to: 'Q', at: 1_000, id: 1 })
  })

  it('загальний чат бачать усі, а на вході приходить лише дозволена історія', () => {
    const { host, a, c } = three()
    host.handle(a, { t: 'chat', to: 'all', text: 'усім' })
    host.handle(a, { t: 'chat', to: 'Q', text: 'таємно' })
    expect(texts(c)).toEqual(['усім'])
    const token = (c.msgs.find((m) => m.t === 'welcome') as Extract<HostMsg, { t: 'welcome' }>).token
    const again = join(host, 'C', undefined, { token })
    expect(texts(again)).toEqual(['усім'])
    const token2 = (a.msgs.find((m) => m.t === 'welcome') as Extract<HostMsg, { t: 'welcome' }>).token
    expect(texts(join(host, 'A', undefined, { token: token2 }))).toEqual(['усім', 'таємно'])
  })

  it('адмін бачить усі приватні розмови, а звичайний вигляд хоста лише свої', () => {
    const { host, a, b, c } = three() // a (P) це гравець-хост
    host.handle(b, { t: 'chat', to: 'R', text: 'B до C' })
    host.handle(b, { t: 'chat', to: 'P', text: 'B до A' })
    host.handle(c, { t: 'chat', to: 'all', text: 'загальне' })
    expect(texts(a)).toEqual(['B до A', 'загальне'])
    expect(host.adminChats().map((m) => m.text)).toEqual(['B до C', 'B до A'])
  })

  it('невалідні повідомлення відхиляються', () => {
    const { host, a } = three()
    const spectator = join(host, 'S')
    for (const bad of [{ to: 'all', text: '   ' }, { to: 'all', text: 'x'.repeat(501) }, { to: 'all', text: 5 }, { to: 7, text: 'a' }]) {
      host.handle(a, { t: 'chat', ...bad })
      expect(a.lastError?.code).toBe('bad_message')
    }
    host.handle(a, { t: 'chat', to: 'P', text: 'собі' })
    expect(a.lastError?.code).toBe('not_allowed')
    host.handle(a, { t: 'chat', to: 'Z', text: 'нікому' })
    expect(a.lastError?.message).toMatch(/отримувача/)
    host.handle(spectator, { t: 'chat', to: 'all', text: 'я без держави' })
    expect(spectator.lastError?.code).toBe('not_allowed')
    expect(host.adminChats()).toEqual([])
    expect(chats(a)).toEqual([])
  })

  it('флуд: не більше 5 повідомлень за 5 секунд', () => {
    const { host, a, b, tick } = three()
    for (let i = 0; i < 7; i++) host.handle(a, { t: 'chat', to: 'all', text: `m${i}` })
    expect(texts(b)).toHaveLength(5)
    expect(a.lastError?.message).toMatch(/Забагато/)
    tick(5_001)
    host.handle(a, { t: 'chat', to: 'all', text: 'знову' })
    expect(texts(b)).toHaveLength(6)
  })

  it('флуд іншими діями: не більше 30 за 5 секунд', () => {
    const { host, a, b, tick } = three()
    for (let i = 0; i < 31; i++) host.handle(a, { t: 'setName', name: `Ім'я${i}` })
    expect(a.lastError?.message).toBe('Забагато дій, зачекайте кілька секунд')
    expect(b.view.players.find((x) => x.id === a.view.you)?.name).not.toBe("Ім'я30") // останні дії відкинуто
    tick(5_001)
    host.handle(a, { t: 'setName', name: 'Знову' })
    expect(b.view.players.find((x) => x.id === a.view.you)?.name).toBe('Знову')
  })

  it('журнал обмежений останніми 500', () => {
    const { host, a, tick } = three()
    for (let i = 0; i < 520; i++) {
      tick(6_000)
      host.handle(a, { t: 'chat', to: 'Q', text: `m${i}` })
    }
    const log = host.adminChats()
    expect(log).toHaveLength(500)
    expect(log[0]?.text).toBe('m20')
  })
})

describe('перейменування юнітів', () => {
  it('гравець перейменовує свій юніт, усі бачать нове ім’я', () => {
    const { host, p, q } = setup()
    host.start()
    const mine = p.view.state.units.find((u) => u.owner === 'P')!
    host.handle(p, { t: 'rename', unit: mine.id, name: ' Гвардія ' })
    expect(q.view.state.units.find((u) => u.id === mine.id)?.name).toBe('Гвардія')
  })

  it('чужий юніт перейменувати не можна', () => {
    const { host, p, q } = setup()
    host.start()
    const theirs = q.view.state.units.find((u) => u.owner === 'Q')!
    host.handle(p, { t: 'rename', unit: theirs.id, name: 'Злодій' })
    expect(p.lastError).toBeDefined()
    expect(q.view.state.units.find((u) => u.id === theirs.id)?.name).toBe(theirs.name)
  })

  it('схема: надто довге ім’я відкидається', () => {
    expect(parseClientMsg({ t: 'rename', unit: 'u1', name: 'я'.repeat(31) })).toBeNull()
    expect(parseClientMsg({ t: 'rename', unit: 'u1', name: '' })).not.toBeNull()
  })
})

describe('боти', () => {
  const start = () => {
    const host = new GameHost({ map: testMap, password: 'pw', rng: () => 0.5 })
    const p = join(host, 'Піт', 'P')
    host.setBot('Q', 'easy')
    host.setBot('R', 'easy')
    host.start()
    return { host, p }
  }

  it('бот займає державу, і людина не може її взяти', () => {
    const host = new GameHost({ map: testMap, password: 'pw' })
    host.setBot('Q', 'easy')
    const c = join(host, 'Кім', 'Q')
    expect(c.lastError?.message).toMatch(/зайнято/)
    expect(c.view.bots).toEqual([{ power: 'Q', level: 'easy' }])
  })

  it('хід рахується, щойно людина здала накази: боти вже здали свої', () => {
    const { host, p } = start()
    expect(p.view.submitted.sort()).toEqual(['Q', 'R'])
    host.handle(p, { t: 'orders', orders: [{ type: 'hold', unit: 'u1' }] })
    expect(p.view.state.turn).toBeGreaterThan(1)
    expect(p.view.state.phase).toBe('move')
  })

  it('до здачі наказів людиною хід не рахується', () => {
    const { p } = start()
    expect(p.view.state.turn).toBe(1)
    expect(p.view.submitted).not.toContain('P')
  })

  it('невідому державу чи непідтримуваний рівень відхиляє', () => {
    const host = new GameHost({ map: testMap, password: 'pw' })
    expect(() => host.setBot('X', 'easy')).toThrow(/Такої держави/)
    expect(() => host.setBot('Q', 'nightmare' as never)).toThrow(/Такого рівня/)
  })

  it('віддана боту держава звільняє гравця, а зняття бота повертає її до вільних', () => {
    const host = new GameHost({ map: testMap, password: 'pw' })
    const q = join(host, 'Кім', 'Q')
    host.setBot('Q', 'easy')
    expect(q.view.yourPower).toBeNull()
    host.removeBot('Q')
    host.handle(q, { t: 'claim', power: 'Q' })
    expect(q.view.yourPower).toBe('Q')
  })

  it('гра з одним гравцем і ботами доходить до ФОРМУ без force', () => {
    const { host, p } = start()
    for (let i = 0; i < 12 && p.view.state.phase !== 'form' && !p.view.state.winners.length; i++) {
      host.handle(p, { t: 'orders', orders: [] })
    }
    expect(p.view.state.turn).toBeGreaterThan(2)
  })
})

describe('дипломатія і фрази ботів', () => {
  const chats = (c: FakeConn) => c.msgs.filter((m): m is Extract<HostMsg, { t: 'chat' }> => m.t === 'chat').flatMap((m) => m.messages)

  it('бот приймає союз від людини й пише їй приватно', () => {
    const host = new GameHost({ map: testMap, password: 'pw', rng: () => 0 })
    const p = join(host, 'Піт', 'P')
    host.setBot('Q', 'medium')
    host.start()
    host.handle(p, { t: 'ally', action: 'propose', other: 'Q' })
    expect(p.view.state.alliances.some((a) => a.a === 'P' && a.b === 'Q')).toBe(true)
    const said = chats(p).filter((m) => m.from === 'Q')
    expect(said).toHaveLength(1)
    expect(said[0]?.to).toBe('P')
  })

  it('бот Новачок відповідає на пропозицію союзом або відмовою і щоразу пише людині', () => {
    for (const r of [0.1, 0.5, 0.9]) {
      const host = new GameHost({ map: testMap, password: 'pw', rng: () => r })
      const p = join(host, 'Піт', 'P')
      host.setBot('Q', 'easy')
      host.start()
      host.handle(p, { t: 'ally', action: 'propose', other: 'Q' })
      expect(p.view.state.proposals).toHaveLength(0)
      expect(chats(p).filter((m) => m.from === 'Q')).toHaveLength(1)
    }
  })

  it('бот пише гравцеві, коли той розриває союз із ним', () => {
    const host = new GameHost({ map: testMap, password: 'pw', rng: () => 0 })
    const p = join(host, 'Піт', 'P')
    host.setBot('Q', 'medium')
    host.start()
    host.handle(p, { t: 'ally', action: 'propose', other: 'Q' })
    const before = chats(p).length
    host.handle(p, { t: 'ally', action: 'break', other: 'Q' })
    expect(chats(p).length).toBe(before + 1)
  })

  it('до людей у чаті нічого не йде, якщо вони не причетні, і бот не пише іншому боту', () => {
    const host = new GameHost({ map: testMap, password: 'pw', rng: () => 0 })
    const p = join(host, 'Піт', 'P')
    host.setBot('Q', 'medium')
    host.setBot('R', 'medium')
    host.start()
    expect(chats(p).filter((m) => m.to !== 'all' && m.to !== 'P')).toHaveLength(0)
  })

  it('мова основної фрази береться з налаштувань хоста', () => {
    const host = new GameHost({ map: testMap, password: 'pw', rng: () => 0.5, lang: 'en' })
    const p = join(host, 'Піт', 'P')
    host.setBot('Q', 'medium')
    host.start()
    host.handle(p, { t: 'ally', action: 'propose', other: 'Q' })
    const text = chats(p).find((m) => m.from === 'Q')?.text ?? ''
    expect(/[а-яіїєґ]/i.test(text)).toBe(false)
  })
})

describe('прохання до ботів', () => {
  const chats = (c: FakeConn) => c.msgs.filter((m): m is Extract<HostMsg, { t: 'chat' }> => m.t === 'chat').flatMap((m) => m.messages)
  const start = (allied = true) => {
    const host = new GameHost({ map: testMap, password: 'pw', rng: () => 0.5 })
    const p = join(host, 'Піт', 'P')
    host.setBot('Q', 'medium')
    host.start()
    const unit = (id: string, owner: string, at: string) => ({ id, owner, type: 'army' as const, at, name: id })
    host.setState({
      ...host.state,
      units: [unit('a', 'P', 'p1'), unit('b', 'Q', 'p3'), unit('b2', 'Q', 'p4'), unit('c', 'R', 'p0')],
      alliances: allied ? [{ a: 'P', b: 'Q', announced: true }] : []
    })
    return { host, p }
  }

  it('союзний бот підтримує атаку, і вона вдається', () => {
    const { host, p } = start()
    host.handle(p, { t: 'help', bot: 'Q', unit: 'a', to: 'p0' })
    expect(p.view.myHelp).toEqual([{ unit: 'a', bot: 'Q', to: 'p0', reply: 'yes' }])
    expect(chats(p).filter((m) => m.from === 'Q' && m.to === 'P')).toHaveLength(1)
    host.handle(p, { t: 'orders', orders: [{ type: 'move', unit: 'a', to: 'p0' }] })
    expect(p.view.state.units.find((u) => u.id === 'a')?.at).toBe('p0')
    expect(p.view.myHelp).toEqual([])
  })

  it('без союзу бот відмовляє, і атака 1 на 1 не проходить', () => {
    const { host, p } = start(false)
    host.handle(p, { t: 'help', bot: 'Q', unit: 'a', to: 'p0' })
    expect(p.view.myHelp?.[0]?.reply).toBe('notAlly')
    host.handle(p, { t: 'orders', orders: [{ type: 'move', unit: 'a', to: 'p0' }] })
    expect(p.view.state.units.find((u) => u.id === 'a')?.at).toBe('p1')
  })

  it('якщо людина пішла не туди, куди просила, бот виконує свій план', () => {
    const { host, p } = start()
    host.handle(p, { t: 'help', bot: 'Q', unit: 'a', to: 'p0' })
    const b2 = p.view.state.units.find((u) => u.id === 'b2')?.at
    host.handle(p, { t: 'orders', orders: [{ type: 'move', unit: 'a', to: 'p6' }] })
    expect(p.view.state.units.find((u) => u.id === 'b2')?.at).toBe(b2)
    // людина пішла в p6, а не в p0, тож обіцяної підтримки нема, а свій план бота (хід b у p0) вже не залежить від прохання
    expect(p.view.state.units.find((u) => u.id === 'a')?.at).toBe('p6')
  })

  it('просити можна лише бота, лише для свого юніта й один раз на юніт', () => {
    const { host, p } = start()
    host.handle(p, { t: 'help', bot: 'R', unit: 'a' })
    expect(p.lastError?.message).toMatch(/лише в бота/)
    host.handle(p, { t: 'help', bot: 'Q', unit: 'c' })
    expect(p.lastError?.message).toMatch(/не ваш/)
    host.handle(p, { t: 'help', bot: 'Q', unit: 'a' })
    host.handle(p, { t: 'help', bot: 'Q', unit: 'a', to: 'p0' })
    expect(p.lastError?.message).toMatch(/вже просили/)
  })

  it('протокол відкидає прохання без бота чи юніта', () => {
    expect(parseClientMsg({ t: 'help', bot: 'Q' })).toBeNull()
    expect(parseClientMsg({ t: 'help', bot: 'Q', unit: 'a', to: 5 })).toBeNull()
    expect(parseClientMsg({ t: 'help', bot: 'Q', unit: 'a', to: 'p0' })).toEqual({ t: 'help', bot: 'Q', unit: 'a', to: 'p0' })
  })
})

describe('запис партії', () => {
  it('пише кадр кожної фази й віддає запис гравцям лише після кінця гри', () => {
    const { host, p, q } = setup()
    host.start()
    host.handle(p, { t: 'orders', orders: [{ type: 'move', unit: 'u1', to: 'p0' }] })
    host.handle(q, { t: 'orders', orders: [] })
    expect(host.frames.map((f) => `${f.turn}${f.phase}`)).toEqual(['1move', '1paint', '2move'])
    expect(p.view.replay).toBeUndefined()
    host.setState({ ...host.state, winners: ['P'] })
    expect(p.view.replay?.map((f) => f.turn)).toEqual([1, 1, 2])
    expect(p.view.replay?.at(-1)?.winners).toEqual(['P'])
  })
})

describe('адмін-панель', () => {
  const move = (unit: string, to: string) => ({ type: 'move', unit, to })
  const started = () => {
    const ctx = setup()
    ctx.host.start()
    return ctx
  }
  const at = (host: GameHost, id: string) => host.state.units.find((u) => u.id === id)?.at

  it('правку бачать усі, у журналі є рядок без наказів', () => {
    const { host, p, q } = started()
    host.adminEdit({ t: 'move', unit: 'u1', to: 'p3' })
    expect(q.view.state.units.find((u) => u.id === 'u1')?.at).toBe('p3')
    expect(p.view.log.some((l) => l === 'Адмін переставив юніт u1 (P): p1 → p3')).toBe(true)
    host.adminEdit({ t: 'add', owner: 'Q', type: 'fleet', at: 'x/nc' })
    host.adminEdit({ t: 'owner', province: 'p0', owner: null })
    host.adminEdit({ t: 'remove', unit: 'u2' })
    expect(host.state.units.some((u) => u.id === 'u2')).toBe(false)
    expect(q.view.log).toEqual(expect.arrayContaining(['Адмін додав флот Q у x/nc', 'Адмін змінив власника p0: нейтральна', 'Адмін прибрав юніт u2']))
  })

  it('правка скидає здані накази, рядок про скидання лише якщо щось було здано', () => {
    const { host, p, q } = started()
    host.adminEdit({ t: 'owner', province: 'p0', owner: 'P' })
    expect(host.adminOrders().orders).toEqual([])
    expect(q.view.log.some((l) => l.includes('Накази цієї фази скинуто'))).toBe(false)
    host.handle(p, { t: 'orders', orders: [move('u1', 'p0')] })
    expect(p.view.myOrders).toHaveLength(1)
    host.adminEdit({ t: 'owner', province: 'p0', owner: 'Q' })
    expect(p.view.myOrders).toEqual([])
    expect(p.view.submitted).toEqual([])
    expect(q.view.log.some((l) => l.includes('Накази цієї фази скинуто'))).toBe(true)
  })

  it('невалідна правка кидає помилку й не змінює стан', () => {
    const { host } = started()
    const before = host.state
    expect(() => host.adminEdit({ t: 'move', unit: 'u1', to: 'sA' })).toThrow('Туди не можна поставити цей юніт')
    expect(host.state).toBe(before)
  })

  it('до старту й після перемоги правка заборонена', () => {
    const { host } = setup()
    expect(() => host.adminEdit({ t: 'remove', unit: 'u1' })).toThrow('Гру ще не розпочато')
    host.start()
    host.setState({ ...host.state, winners: ['P'] })
    expect(() => host.adminEdit({ t: 'remove', unit: 'u1' })).toThrow('Гру завершено')
  })

  it('чужий вигляд не має наказів, а адмін бачить усі таємні союзи', () => {
    const { host, p, q } = setup()
    const r = join(host, 'Рік', 'R')
    host.start()
    host.handle(p, { t: 'ally', action: 'propose', other: 'R' })
    host.handle(r, { t: 'ally', action: 'accept', other: 'P' })
    host.handle(p, { t: 'orders', orders: [move('u1', 'p0')] })
    expect(q.view.state.alliances).toEqual([])
    expect(JSON.stringify(q.view)).not.toContain('"type":"move"')
    const info = host.adminOrders()
    expect(info.alliances).toEqual([{ a: 'P', b: 'R', announced: false }])
    expect(info.orders[0]?.[0]).toBe('P')
  })

  it('відкат до попереднього ХОДУ повертає юніти, обрізає запис і точки', () => {
    const { host, p, q } = started()
    host.handle(p, { t: 'orders', orders: [move('u1', 'p0')] })
    host.handle(q, { t: 'orders', orders: [] })
    expect(host.state.turn).toBe(2)
    expect(host.adminOrders().rollback).toEqual([{ turn: 2, phase: 'move' }, { turn: 1, phase: 'move' }])
    host.rollback(1, 'move')
    expect(at(host, 'u1')).toBe('p1')
    expect(host.state.turn).toBe(1)
    expect(host.frames.map((f) => `${f.turn}${f.phase}`)).toEqual(['1move'])
    expect(host.adminOrders().rollback).toEqual([{ turn: 1, phase: 'move' }])
    expect(q.view.state.turn).toBe(1)
    expect(q.view.log.some((l) => l === 'Адмін відкотив гру до початку фази move ходу 1')).toBe(true)
  })

  it('відкат до початку поточної фази скасовує правки', () => {
    const { host } = started()
    host.adminEdit({ t: 'remove', unit: 'u1' })
    host.rollback(1, 'move')
    expect(at(host, 'u1')).toBe('p1')
  })

  it('відкат у ВІДСТУП повертає вибитих', () => {
    const { host } = started()
    const u1 = host.state.units.find((u) => u.id === 'u1')!
    host.setState({ ...host.state, phase: 'retreat', units: host.state.units.filter((u) => u.id !== 'u1'), retreats: [{ unit: u1, attackFrom: 'p0' }] })
    host.adminEdit({ t: 'owner', province: 'p0', owner: 'Q' })
    host.rollback(1, 'retreat')
    expect(host.state.retreats.map((r) => r.unit.id)).toEqual(['u1'])
    expect(host.state.owners['p0']).toBeNull()
  })

  it('список відкату без ПОФАРБУВАННЯ й з поточною фазою', () => {
    const { host, p, q } = started()
    expect(host.adminOrders().rollback).toEqual([{ turn: 1, phase: 'move' }])
    host.handle(p, { t: 'orders', orders: [] })
    host.handle(q, { t: 'orders', orders: [] })
    expect(host.adminOrders().rollback.some((r) => r.phase === 'paint')).toBe(false)
    expect(host.adminOrders().rollback[0]).toEqual({ turn: host.state.turn, phase: host.state.phase })
  })

  it('відкат після перемоги прибирає переможців; невідома точка відхиляється', () => {
    const { host } = started()
    host.setState({ ...host.state, winners: ['P'] })
    host.rollback(1, 'move')
    expect(host.state.winners).toEqual([])
    expect(() => host.rollback(9, 'move')).toThrow('Такої точки відкату немає')
  })

  it('боти здають накази знову після правки', () => {
    const { host } = setup()
    host.setBot('R', 'easy')
    host.start()
    expect(host.adminOrders().orders.map(([pw]) => pw)).toContain('R')
    host.adminEdit({ t: 'owner', province: 'p0', owner: 'P' })
    expect(host.adminOrders().orders.map(([pw]) => pw)).toContain('R')
    expect(host.state.turn).toBe(1)
  })

  it('знімок і відновлення зберігають точки, старе збереження без них відновлюється', () => {
    const { host, p, q } = started()
    host.handle(p, { t: 'orders', orders: [] })
    host.handle(q, { t: 'orders', orders: [] })
    const save = JSON.parse(JSON.stringify(host.snapshot()))
    const back = GameHost.restore(save, { map: testMap })
    expect(back.adminOrders().rollback).toEqual(host.adminOrders().rollback)
    back.rollback(1, 'move')
    expect(back.state.turn).toBe(1)
    delete save.checkpoints
    expect(GameHost.restore(save, { map: testMap }).adminOrders().rollback).toEqual([])
  })

  it('образи ботів «Ветеран» зберігаються в знімку, сміття зі збереження відкидається', () => {
    const { host } = started()
    host.setBot('Q', 'veteran')
    expect(host.snapshot().bots).toContainEqual(['Q', 'veteran'])
    const save = JSON.parse(JSON.stringify(host.snapshot()))
    save.botMemory = { Q: { grudges: { P: 3, R: 'x' } }, Z: 5 }
    const back = GameHost.restore(save, { map: testMap })
    expect(back.snapshot().botMemory).toEqual({ Q: { grudges: { P: 3 } } })
    delete save.botMemory
    expect(GameHost.restore(save, { map: testMap }).snapshot().botMemory).toEqual({})
  })
})

describe('підсумок ходу для гравців', () => {
  const clash = () => {
    const { host, p, q } = setup()
    const spectator = join(host, 'Глядач')
    host.start()
    host.setState(stateWith([['a1', 'P', 'army', 'p3'], ['q1', 'Q', 'army', 'p4']]))
    expect(p.view.lastSummary).toBeUndefined()
    host.handle(p, { t: 'orders', orders: [{ type: 'move', unit: 'a1', to: 'p4' }] })
    host.handle(q, { t: 'orders', orders: [{ type: 'move', unit: 'q1', to: 'p0' }] })
    return { host, p, q, spectator }
  }

  it('після розрахунку кожен бачить причини невдач лише власних юнітів', () => {
    const { p, q } = clash()
    const mine = (v: PlayerView) => v.lastSummary?.events.filter((e) => e.kind === 'failed').map((e) => [e.unit?.id, e.reason])
    expect(mine(p.view)).toEqual([['a1', 'bounced']])
    expect(mine(q.view)).toEqual([['q1', 'cut']])
  })

  it('підсумок не розкриває чужих наказів і причин', () => {
    const { p, q } = clash()
    expect(JSON.stringify(p.view.lastSummary)).not.toContain('q1')
    expect(JSON.stringify(q.view.lastSummary)).not.toContain('a1')
    expect(JSON.stringify(p.view.lastSummary)).not.toContain('cut')
    expect(JSON.stringify(q.view.lastSummary)).not.toContain('bounced')
  })

  it('гравець без держави підсумку не отримує, а id росте з кожним розрахунком', () => {
    const { host, p, spectator } = clash()
    expect(spectator.view.lastSummary).toBeUndefined()
    const first = p.view.lastSummary!.id
    expect(first).toBeGreaterThan(0)
    expect(p.view.lastSummary?.turn).toBe(1)
    host.handle(p, { t: 'orders', orders: [] })
    host.forceResolve()
    expect(p.view.lastSummary!.id).toBeGreaterThan(first)
  })

  it('хід і автоматичне ПОФАРБУВАННЯ утворюють один підсумок', () => {
    const { host, p, q } = setup()
    host.start()
    host.setState(stateWith([['a1', 'P', 'army', 'p1'], ['q1', 'Q', 'army', 'p4']]))
    host.handle(p, { t: 'orders', orders: [{ type: 'move', unit: 'a1', to: 'p0' }] })
    host.handle(q, { t: 'orders', orders: [] })
    const kinds = q.view.lastSummary!.events.map((e) => e.kind)
    expect(kinds).toEqual(expect.arrayContaining(['move', 'painted']))
    expect(host.state.turn).toBe(2)
  })

  it('відкат адміна прибирає підсумок', () => {
    const { host, p } = clash()
    host.rollback(1, 'move')
    expect(p.view.lastSummary).toBeUndefined()
  })
})
