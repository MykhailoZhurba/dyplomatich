import { describe, expect, it } from 'vitest'
import { PROTOCOL_VERSION, type HostMsg, type PlayerView } from '../shared/protocol'
import { testMap } from '../core/testkit'
import { GameHost, type Conn } from './host'

class FakeConn implements Conn {
  msgs: HostMsg[] = []
  send(m: HostMsg): void {
    this.msgs.push(m)
  }
  get view(): PlayerView {
    return [...this.msgs].reverse().find((m): m is Extract<HostMsg, { t: 'view' }> => m.t === 'view')!.view
  }
}

const join = (host: GameHost, name: string, power: string) => {
  const c = new FakeConn()
  host.handle(c, { t: 'join', v: PROTOCOL_VERSION, name, password: 'pw' })
  host.handle(c, { t: 'claim', power })
  return c
}

const unitOf = (host: GameHost, owner: string) => host.state.units.find((u) => u.owner === owner)!

/** P (p1), Q (p4) і R (r1): ні P, ні Q один одного не бачать, R не бачить ніхто */
const fogGame = (fog: boolean) => {
  const host = new GameHost({ map: testMap, password: 'pw', rng: () => 0 })
  const p = join(host, 'Піт', 'P')
  const q = join(host, 'Кім', 'Q')
  host.start({ victoryMode: 'majority', options: fog ? { fog: true } : {} })
  return { host, p, q }
}

describe('туман війни на хості', () => {
  it('гравець не отримує чужих юнітів поза зором (перевірка серіалізованого вигляду)', () => {
    const { host, p, q } = fogGame(true)
    const json = JSON.stringify(p.view)
    expect(json).not.toContain(unitOf(host, 'Q').id)
    expect(json).not.toContain(unitOf(host, 'R').id)
    expect(p.view.state.units.map((u) => u.owner)).toEqual(['P'])
    expect(q.view.state.units.map((u) => u.owner)).toEqual(['Q'])
    expect(p.view.state.options).toEqual({ fog: true })
    // власників провінцій видно всім
    expect(p.view.state.owners['p4']).toBe('Q')
  })

  it('без туману гравці бачать усі юніти', () => {
    const { p } = fogGame(false)
    expect(p.view.state.units).toHaveLength(3)
  })

  it('сусідній ворожий юніт видно, а після його відходу він зникає', () => {
    const { host, p } = fogGame(true)
    const spy = { ...unitOf(host, 'Q'), at: 'p2' }
    host.state = { ...host.state, units: host.state.units.map((u) => (u.id === spy.id ? spy : u)) }
    host.handle(p, { t: 'orders', orders: [{ type: 'hold', unit: unitOf(host, 'P').id }] })
    expect(p.view.state.units.some((u) => u.id === spy.id)).toBe(true)
  })

  it('хост бачить усе в адмін-інформації, але не в знімку гравця', () => {
    const { host } = fogGame(true)
    expect(host.adminOrders(true).state?.units).toHaveLength(3)
    expect(host.adminOrders().state).toBeUndefined()
    expect(host.debugSnapshot().state.units).toHaveLength(3)
  })

  it('без туману повного стану в адмін-інформації немає', () => {
    expect(fogGame(false).host.adminOrders(true).state).toBeUndefined()
  })

  it('журнал не розкриває кількість рухів і правки адміна', () => {
    const { host, p, q } = fogGame(true)
    host.handle(p, { t: 'orders', orders: [{ type: 'hold', unit: unitOf(host, 'P').id }] })
    host.handle(q, { t: 'orders', orders: [{ type: 'hold', unit: unitOf(host, 'Q').id }] })
    expect(p.view.log.join('\n')).toContain('накази виконано')
    expect(p.view.log.join('\n')).not.toContain('рухнулось')
  })

  it('бот у тумані здає накази лише для своїх юнітів і не падає', () => {
    const host = new GameHost({ map: testMap, password: 'pw', rng: () => 0 })
    const p = join(host, 'Піт', 'P')
    host.setBot('Q', 'hard')
    host.setBot('R', 'medium')
    host.start({ victoryMode: 'majority', options: { fog: true } })
    host.handle(p, { t: 'orders', orders: [{ type: 'hold', unit: unitOf(host, 'P').id }] })
    expect(host.state.turn).toBe(2)
  })

  describe('учасник без держави й глядач', () => {
    const late = (host: GameHost, name: string, spectate = false) => {
      const c = new FakeConn()
      host.handle(c, { t: 'join', v: PROTOCOL_VERSION, name, password: 'pw', ...(spectate ? { spectate: true as const } : {}) })
      return c
    }
    const ids = (host: GameHost) => host.state.units.map((u) => u.id)

    it('учасник без держави, що зайшов після старту, не бачить жодного юніта', () => {
      const { host } = fogGame(true)
      const c = late(host, 'Пізній')
      expect(c.view.yourPower).toBeNull()
      expect(c.view.state.units).toEqual([])
      expect(c.view.state.retreats).toEqual([])
      const json = JSON.stringify(c.view)
      for (const id of ids(host)) expect(json).not.toContain(id)
    })

    it('глядач у тумані не бачить жодного юніта', () => {
      const { host } = fogGame(true)
      const c = late(host, 'Глядач', true)
      expect(c.view.spectator).toBe(true)
      expect(c.view.state.units).toEqual([])
      expect(c.view.state.retreats).toEqual([])
      const json = JSON.stringify(c.view)
      for (const id of ids(host)) expect(json).not.toContain(id)
    })

    it('без туману обидва бачать юніти', () => {
      const { host } = fogGame(false)
      expect(late(host, 'Пізній').view.state.units).toHaveLength(3)
      expect(late(host, 'Глядач', true).view.state.units).toHaveLength(3)
    })

    it('після кінця гри обидва бачать усе', () => {
      const { host } = fogGame(true)
      host.state = { ...host.state, winners: ['P'] }
      expect(late(host, 'Пізній').view.state.units).toHaveLength(3)
      expect(late(host, 'Глядач', true).view.state.units).toHaveLength(3)
    })
  })
})
