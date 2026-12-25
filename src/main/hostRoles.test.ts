import { describe, expect, it } from 'vitest'
import { testMap } from '../core/testkit'
import { PROTOCOL_VERSION, type ChatMessage, type HostMsg, type PlayerView } from '../shared/protocol'
import type { Role } from '../shared/roles'
import { GameHost, type Conn } from './host'

class FakeConn implements Conn {
  msgs: HostMsg[] = []
  send(m: HostMsg): void {
    this.msgs.push(m)
  }
  get view(): PlayerView {
    return [...this.msgs].reverse().find((m): m is Extract<HostMsg, { t: 'view' }> => m.t === 'view')!.view
  }
  get errors(): string[] {
    return this.msgs.flatMap((m) => (m.t === 'error' ? [m.message] : []))
  }
  get chat(): ChatMessage[] {
    return this.msgs.flatMap((m) => (m.t === 'chat' ? m.messages : []))
  }
}

const join = (host: GameHost, name: string, power?: string, role?: Role) => {
  const c = new FakeConn()
  host.handle(c, { t: 'join', v: PROTOCOL_VERSION, name, password: 'pw' })
  if (power) host.handle(c, { t: 'claim', power, ...(role ? { role } : {}) })
  return c
}

const NO_RIGHT = 'Ваша роль цього не дозволяє'
const roleIn = (c: FakeConn) => c.view.players.find((p) => p.id === c.view.you)?.role

/** Держава P з повним складом, Q з одним главою */
const setup = () => {
  const host = new GameHost({ map: testMap, password: 'pw', rng: () => 0 })
  const crew = {
    head: join(host, 'Петро', 'P'),
    marshal: join(host, 'Марко', 'P', 'marshal'),
    foreign: join(host, 'Зоя', 'P', 'foreign'),
    culture: join(host, 'Кіра', 'P', 'culture'),
    citizen: join(host, 'Женя', 'P', 'citizen')
  }
  const q = join(host, 'Кім', 'Q')
  return { host, q, ...crew }
}

describe('місця в державі', () => {
  it('кожна роль, крім жителя, одна на державу, а жителів скільки завгодно', () => {
    const { host, marshal, citizen } = setup()
    expect(roleIn(marshal)).toBe('marshal')
    for (const role of ['head', 'marshal', 'foreign', 'culture'] as const) {
      const c = join(host, 'Зайвий', 'P', role)
      expect(c.errors).toEqual(['Цю роль у державі вже зайнято'])
      expect(c.view.yourPower).toBeNull()
    }
    expect(join(host, 'Другий житель', 'P', 'citizen').errors).toEqual([])
    expect(roleIn(citizen)).toBe('citizen')
  })

  it('до старту роль можна змінити на вільну в тій самій державі', () => {
    const { host, marshal } = setup()
    host.handle(marshal, { t: 'claim', power: 'P', role: 'citizen' })
    expect(roleIn(marshal)).toBe('citizen')
    expect(join(host, 'Новий', 'P', 'marshal').errors).toEqual([])
  })

  it('гра не починається, доки в держави з людьми нема ні глави, ні маршала', () => {
    const host = new GameHost({ map: testMap, password: 'pw' })
    const c = join(host, 'Зоя', 'P', 'foreign')
    expect(() => host.start()).toThrow('Державі P потрібен президент або маршал')
    host.handle(c, { t: 'claim', power: 'P', role: 'marshal' })
    host.start()
    expect(host.started).toBe(true)
  })

  it('ролі зберігаються разом із партією, а старе збереження без ролі дає главу держави', () => {
    const { host } = setup()
    host.start()
    const save = structuredClone(host.snapshot())
    expect(GameHost.restore(save, { map: testMap }).snapshot().players.map((p) => p.role)).toEqual(['head', 'marshal', 'foreign', 'culture', 'citizen', 'head'])
    const old = { ...save, players: save.players.slice(0, 1).map((p) => ({ ...p, role: undefined })) }
    expect(GameHost.restore(old, { map: testMap }).debugSnapshot().players[0]).toMatchObject({ power: 'P' })
    const back = GameHost.restore(old, { map: testMap })
    expect(back.snapshot().players[0]?.role).toBeUndefined()
    expect(back.viewFor({ ...old.players[0]!, conn: null }).players[0]?.role).toBe('head')
  })
})

describe('права під час гри', () => {
  const units = (host: GameHost, power: string) => host.state.units.filter((u) => u.owner === power)

  it('накази здають лише глава й маршал, і діє останній зареєстрований набір', () => {
    const { host, head, marshal, foreign, culture, citizen } = setup()
    host.start()
    const u = units(host, 'P')[0]!
    host.handle(head, { t: 'orders', orders: [{ type: 'move', unit: u.id, to: 'p0' }] })
    host.handle(marshal, { t: 'orders', orders: [{ type: 'hold', unit: u.id }] })
    expect(head.view.myOrders).toEqual([{ type: 'hold', unit: u.id }])
    expect(head.view.submittedBy).toBe(marshal.view.you)
    host.handle(head, { t: 'orders', orders: [{ type: 'move', unit: u.id, to: 'p0' }] })
    expect(marshal.view.myOrders).toEqual([{ type: 'move', unit: u.id, to: 'p0' }])
    for (const c of [culture, citizen]) {
      host.handle(c, { t: 'orders', orders: [] })
      expect(c.errors).toEqual([NO_RIGHT])
    }
    host.handle(foreign, { t: 'orders', orders: [{ type: 'hold', unit: u.id }] })
    // Радники бачать накази своєї держави, інша держава ні
    expect(citizen.view.myOrders).toEqual([{ type: 'move', unit: u.id, to: 'p0' }])
  })

  it('наказ одного з командирів достатній, щоб хід порахувався', () => {
    const { host, marshal, q } = setup()
    host.start()
    host.handle(q, { t: 'orders', orders: [] })
    expect(host.state.turn).toBe(1)
    host.handle(marshal, { t: 'orders', orders: [] })
    expect(host.state.turn).toBe(2)
    expect(marshal.view.submittedBy).toBeUndefined()
  })

  it('союзи, договори й нічия лише за главою та міністром закордонних справ', () => {
    const { host, head, marshal, foreign, culture, citizen, q } = setup()
    host.start()
    for (const c of [marshal, culture, citizen]) {
      host.handle(c, { t: 'ally', action: 'propose', other: 'Q' })
      host.handle(c, { t: 'treaty', action: 'propose', other: 'Q', clauses: [{ t: 'nonAggression', until: 3 }] })
      host.handle(c, { t: 'draw', vote: true })
      expect(c.errors).toEqual([NO_RIGHT, NO_RIGHT, NO_RIGHT])
    }
    expect(host.state.proposals).toEqual([])
    host.handle(foreign, { t: 'ally', action: 'propose', other: 'Q' })
    host.handle(q, { t: 'ally', action: 'accept', other: 'P' })
    expect(host.state.alliances).toHaveLength(1)
    // Таємний союз бачить уся держава
    expect(citizen.view.state.alliances).toHaveLength(1)
    host.handle(head, { t: 'draw', vote: true })
    expect(host.state.drawVotes).toEqual(['P'])
  })

  it('зраду вирішує дипломатія: маршал її не ставить і не стирає, а міністр не здає накази', () => {
    const { host, marshal, foreign, q } = setup()
    host.start()
    host.handle(foreign, { t: 'ally', action: 'propose', other: 'Q' })
    host.handle(q, { t: 'ally', action: 'accept', other: 'P' })
    host.handle(marshal, { t: 'orders', orders: [], betray: ['Q'] })
    expect(marshal.view.myBetray).toEqual([])
    host.handle(foreign, { t: 'orders', orders: [], betray: ['Q'] })
    expect(foreign.view.submittedBy).toBe(marshal.view.you)
    host.handle(marshal, { t: 'orders', orders: [] })
    expect(marshal.view.myBetray).toEqual(['Q'])
    host.handle(q, { t: 'orders', orders: [] })
    expect(host.state.alliances).toEqual([])
  })

  it('сама лише зрада не рахується зданими наказами', () => {
    const { host, foreign, q } = setup()
    host.start()
    host.handle(foreign, { t: 'orders', orders: [], betray: ['Q'] })
    host.handle(q, { t: 'orders', orders: [] })
    expect(host.state.turn).toBe(1)
  })

  it('називати юніти можуть лише командири', () => {
    const { host, marshal, citizen } = setup()
    host.start()
    const u = units(host, 'P')[0]!
    host.handle(citizen, { t: 'rename', unit: u.id, name: 'Ні' })
    expect(citizen.errors).toEqual([NO_RIGHT])
    host.handle(marshal, { t: 'rename', unit: u.id, name: 'Гвардія' })
    expect(units(host, 'P')[0]!.name).toBe('Гвардія')
  })

  it('держава без дипломата не блокує нічию', () => {
    const host = new GameHost({ map: testMap, password: 'pw' })
    join(host, 'Марко', 'P', 'marshal')
    const q = join(host, 'Кім', 'Q')
    host.start()
    host.handle(q, { t: 'draw', vote: true })
    expect(host.state.drawn).toBe(true)
  })
})

describe('чат держави', () => {
  it('внутрішню раду бачать лише люди держави, і видно, хто пише', () => {
    const { host, citizen, head, q } = setup()
    host.start()
    host.handle(citizen, { t: 'chat', to: 'P', text: 'Йдемо на південь' })
    expect(head.chat.at(-1)).toMatchObject({ from: 'P', to: 'P', by: { name: 'Женя', role: 'citizen' } })
    expect(q.chat).toEqual([])
  })

  it('сам-один гравець пише без підпису ролі', () => {
    const { host, q, head } = setup()
    host.handle(q, { t: 'chat', to: 'all', text: 'Привіт' })
    expect(head.chat.at(-1)?.by).toBeUndefined()
  })
})

describe('хост розсаджує людей', () => {
  it('після старту новачок отримує роль від хоста разом з історією чату держави', () => {
    const { host, head, marshal } = setup()
    host.start()
    host.handle(head, { t: 'chat', to: 'P', text: 'План' })
    const late = join(host, 'Пізній')
    host.handle(late, { t: 'claim', power: 'P', role: 'citizen' })
    expect(late.view.yourPower).toBeNull()
    expect(() => host.setSeat(late.view.you, 'P', 'marshal')).toThrow('Цю роль у державі вже зайнято')
    host.setSeat(marshal.view.you, null)
    expect(marshal.view.yourPower).toBeNull()
    host.setSeat(late.view.you, 'P', 'marshal')
    expect(roleIn(late)).toBe('marshal')
    expect(late.chat.map((m) => m.text)).toEqual(['План'])
    expect(late.view.log.at(-1)).toBe('Хост змінив склад держави P')
  })

  it('у державу бота, вигадану державу чи глядача посадити не можна', () => {
    const { host, marshal } = setup()
    host.setBot('R')
    expect(() => host.setSeat(marshal.view.you, 'R')).toThrow('Державу вже зайнято')
    expect(() => host.setSeat(marshal.view.you, 'X')).toThrow('Такої держави немає')
    expect(() => host.setSeat('p99', 'P')).toThrow('Такого гравця немає')
  })

  it('хід чекає на державу, де командувати нема кому, доки хост не порахує сам', () => {
    const { host, head, marshal, q } = setup()
    host.start()
    host.setSeat(head.view.you, null)
    host.setSeat(marshal.view.you, null)
    host.handle(q, { t: 'orders', orders: [] })
    expect(host.state.turn).toBe(1)
    host.forceResolve()
    expect(host.state.turn).toBe(2)
  })
})
