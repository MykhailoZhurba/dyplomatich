import { describe, expect, it } from 'vitest'
import { PROTOCOL_VERSION, type HostMsg, type PlayerView } from '../shared/protocol'
import { stateWith, testMap } from '../core/testkit'
import { GameHost, type Conn } from './host'

class FakeConn implements Conn {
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
  get chats() {
    return this.msgs.flatMap((m) => (m.t === 'chat' ? m.messages : []))
  }
}

const join = (host: GameHost, name: string, power: string) => {
  const c = new FakeConn()
  host.handle(c, { t: 'join', v: PROTOCOL_VERSION, name, password: 'pw' })
  host.handle(c, { t: 'claim', power })
  return c
}

const setup = () => {
  const host = new GameHost({ map: testMap, password: 'pw', rng: () => 0 })
  const p = join(host, 'Піт', 'P')
  const q = join(host, 'Кім', 'Q')
  const r = join(host, 'Рік', 'R')
  host.start()
  return { host, p, q, r }
}
const NA = { t: 'nonAggression' as const, until: 5 }

/** Договір P і Q, одразу чинний */
const signed = () => {
  const s = setup()
  s.host.handle(s.p, { t: 'treaty', action: 'propose', other: 'Q', clauses: [NA] })
  s.host.handle(s.q, { t: 'treaty', action: 'accept', other: 'P', id: 1 })
  return s
}

/** P атакує юніт Q у p4: порушення ненападу. R здає накази просто стоїть */
const violate = (s: ReturnType<typeof setup>) => {
  s.host.setState(stateWith([['a', 'P', 'army', 'p3'], ['q', 'Q', 'army', 'p4'], ['r', 'R', 'army', 'r1']], { treaties: s.host.state.treaties, nextTreatyId: 2 }))
  s.host.handle(s.p, { t: 'orders', orders: [{ type: 'move', unit: 'a', to: 'p4' }] })
  s.host.handle(s.q, { t: 'orders', orders: [] })
  s.host.handle(s.r, { t: 'orders', orders: [] })
}

describe('договори по мережі', () => {
  it('пропозицію бачать лише сторони, а прийнятий договір таємний', () => {
    const { host, p, q, r } = setup()
    host.handle(p, { t: 'treaty', action: 'propose', other: 'Q', clauses: [NA] })
    expect(p.view.state.treaties).toHaveLength(1)
    expect(q.view.state.treaties?.[0]).toMatchObject({ status: 'proposed', proposedBy: 'P' })
    expect(r.view.state.treaties).toEqual([])
    host.handle(q, { t: 'treaty', action: 'accept', other: 'P', id: 1 })
    expect(p.view.state.treaties?.[0]?.status).toBe('active')
    expect(r.view.state.treaties).toEqual([])
    expect(JSON.stringify(r.view)).not.toContain('nextTreatyId')
  })

  it('оголошення робить договір видимим усім, скасування його прибирає', () => {
    const { host, p, q, r } = signed()
    host.handle(q, { t: 'treaty', action: 'announce', other: 'P', id: 1 })
    expect(r.view.state.treaties).toHaveLength(1)
    host.handle(p, { t: 'treaty', action: 'cancel', other: 'Q', id: 1 })
    expect(q.view.state.treaties).toEqual([])
    expect(r.view.state.treaties).toEqual([])
  })

  it('хост перевіряє: чий договір, хто відповідає, до старту, без держави', () => {
    const { host, p, q, r } = signed()
    host.handle(r, { t: 'treaty', action: 'cancel', other: 'P', id: 1 })
    expect(r.lastError?.code).toBe('not_allowed')
    host.handle(p, { t: 'treaty', action: 'cancel', other: 'R', id: 1 })
    expect(p.lastError?.code).toBe('not_allowed')
    host.handle(p, { t: 'treaty', action: 'announce', other: 'Q', id: 77 })
    expect(p.lastError?.message).toBe('Такого договору немає')
    host.handle(p, { t: 'treaty', action: 'propose', other: 'Zz', clauses: [NA] })
    expect(p.lastError?.message).toBe('Такої держави немає')
    host.handle(p, { t: 'treaty', action: 'propose', other: 'Q', clauses: [{ t: 'claim', province: 'sA', by: 'P' }] })
    expect(p.lastError?.code).toBe('not_allowed')
    // пропонувальник не приймає власну пропозицію
    host.handle(q, { t: 'treaty', action: 'propose', other: 'R', clauses: [NA] })
    host.handle(q, { t: 'treaty', action: 'accept', other: 'R', id: 2 })
    expect(q.lastError?.code).toBe('not_allowed')
    // форма повідомлення
    host.handle(p, { t: 'treaty', action: 'propose', other: 'Q', clauses: [] })
    expect(p.lastError?.code).toBe('bad_message')
    host.handle(p, { t: 'treaty', action: 'cancel', other: 'Q' })
    expect(p.lastError?.code).toBe('bad_message')
    const fresh = new GameHost({ map: testMap, password: 'pw' })
    const c = join(fresh, 'x', 'P')
    fresh.handle(c, { t: 'treaty', action: 'propose', other: 'Q', clauses: [NA] })
    expect(c.lastError?.message).toBe('Гру ще не розпочато')
  })

  it('бот відповідає на пропозицію договору', () => {
    const host = new GameHost({ map: testMap, password: 'pw', rng: () => 0 })
    const p = join(host, 'Піт', 'P')
    host.setBot('Q', 'medium')
    host.start()
    host.handle(p, { t: 'treaty', action: 'propose', other: 'Q', clauses: [NA] })
    expect(p.view.state.treaties?.[0]?.status).toBe('active')
  })

  it('договори переживають збереження й відновлення', () => {
    const { host } = signed()
    const back = GameHost.restore(JSON.parse(JSON.stringify(host.snapshot())), { map: testMap })
    expect(back.state.treaties).toEqual(host.state.treaties)
    expect(back.state.nextTreatyId).toBe(2)
  })
})

describe('порушення договорів: звіт', () => {
  it('таємний договір: рядок лише сторонам, не в загальному журналі, і в історії договору', () => {
    const s = signed()
    violate(s)
    const line = 'P порушила договір з Q (ненапад)'
    expect(s.p.chats.map((m) => m.text)).toContain(line)
    expect(s.q.chats.map((m) => m.text)).toContain(line)
    expect(s.r.chats).toEqual([])
    expect(s.p.view.log.join('\n')).not.toContain('порушила')
    expect(s.r.view.log.join('\n')).not.toContain('порушила')
    expect(s.q.chats.find((m) => m.text === line)).toMatchObject({ from: 'host', to: 'Q' })
    expect(s.q.view.state.treaties?.[0]?.violations).toEqual([{ turn: 1, by: 'P', clause: NA }])
    // адмін бачить договір, але службових повідомлень серед приватних розмов немає
    expect(s.host.adminOrders().treaties).toHaveLength(1)
    expect(s.host.adminChats()).toEqual([])
  })

  it('оголошений договір: рядок у загальному журналі', () => {
    const s = signed()
    s.host.handle(s.q, { t: 'treaty', action: 'announce', other: 'P', id: 1 })
    violate(s)
    expect(s.r.view.log).toContain('P порушила договір з Q (ненапад)')
    expect(s.r.chats).toEqual([])
    expect(s.r.view.state.treaties?.[0]?.violations).toHaveLength(1)
  })

  it('претензія: порушення після фази, назва провінції в тексті, один раз за хід', () => {
    const s = setup()
    s.host.handle(s.p, { t: 'treaty', action: 'propose', other: 'Q', clauses: [{ t: 'claim', province: 'p0', by: 'Q' }] })
    s.host.handle(s.q, { t: 'treaty', action: 'accept', other: 'P', id: 1 })
    s.host.setState(stateWith([['a', 'P', 'army', 'p3'], ['q', 'Q', 'army', 'p4'], ['r', 'R', 'army', 'r1']], { treaties: s.host.state.treaties, nextTreatyId: 2 }))
    s.host.handle(s.p, { t: 'orders', orders: [{ type: 'move', unit: 'a', to: 'p0' }] })
    s.host.handle(s.q, { t: 'orders', orders: [] })
    s.host.handle(s.r, { t: 'orders', orders: [] })
    // фаза ХІД пораховано й ПОФАРБУВАННЯ пройшло само: порушення одне, а не два
    const texts = s.q.chats.map((m) => m.text)
    expect(texts).toEqual(['P порушила договір з Q (провінція p0)'])
  })

  it('без договорів рушій нічого не пише', () => {
    const s = setup()
    violate(s)
    expect(s.p.chats).toEqual([])
    expect(s.p.view.log.join('\n')).not.toContain('порушила')
  })
})
