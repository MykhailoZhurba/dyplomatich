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

const twoPlayers = () => {
  const host = new GameHost({ map: testMap, password: 'pw', rng: () => 0 })
  return { host, p: join(host, 'Піт', 'P'), q: join(host, 'Кім', 'Q') }
}

const holdAll = (host: GameHost, conn: FakeConn, power: string) =>
  host.handle(conn, { t: 'orders', orders: host.state.units.filter((u) => u.owner === power).map((u) => ({ type: 'hold' as const, unit: u.id })) })

describe('старт гри з налаштуваннями', () => {
  it('без налаштувань: незайнята держава нейтральна, її юніт стоїть, наказів від неї не чекаємо', () => {
    const { host, p, q } = twoPlayers()
    host.start()
    expect(host.state.options).toBeUndefined()
    expect(host.state.units.some((u) => u.owner === 'R')).toBe(true)
    holdAll(host, p, 'P')
    holdAll(host, q, 'Q')
    expect(host.state.turn).toBe(2)
    expect(host.state.units.find((u) => u.owner === 'R')?.at).toBe('r1')
  })

  it('прибрана держава: юнітів нема, вона вибула, а решта грає як звичайно', () => {
    const { host, p, q } = twoPlayers()
    host.start({ victoryMode: 'majority', options: { removed: ['R'] } })
    expect(host.state.units.some((u) => u.owner === 'R')).toBe(false)
    expect(host.state.eliminated).toEqual(['R'])
    expect(host.state.owners['r1']).toBeNull()
    holdAll(host, p, 'P')
    holdAll(host, q, 'Q')
    expect(host.state.turn).toBe(2)
    expect(p.view.state.options).toEqual({ removed: ['R'] })
  })

  it('режим перемоги з налаштувань потрапляє в стан', () => {
    const { host } = twoPlayers()
    host.start({ victoryMode: 'last' })
    expect(host.state.victoryMode).toBe('last')
  })

  it('не можна прибрати державу, яку зайняв гравець чи бот', () => {
    const { host } = twoPlayers()
    expect(() => host.start({ victoryMode: 'majority', options: { removed: ['Q'] } })).toThrow('Державу вже зайнято')
    host.setBot('R')
    expect(() => host.start({ victoryMode: 'majority', options: { removed: ['R'] } })).toThrow('Державу вже зайнято')
    expect(host.started).toBe(false)
  })

  it.each([
    [{ victoryMode: 'majority', options: { turnLimit: 3 } }],
    [{ victoryMode: 'majority', options: { removed: ['Z'] } }],
    [{ victoryMode: 'majority', options: { removed: ['P', 'Q'] } }],
    [{ victoryMode: 'soon' }],
    ['junk']
  ])('відхиляє некоректні налаштування %j', (setup) => {
    const { host } = twoPlayers()
    expect(() => host.start(setup)).toThrow()
    expect(host.started).toBe(false)
  })

  it('повторний старт нічого не змінює', () => {
    const { host } = twoPlayers()
    host.start({ victoryMode: 'majority', options: { turnLimit: 4 } })
    host.start({ victoryMode: 'last' })
    expect(host.state.victoryMode).toBe('majority')
    expect(host.state.options).toEqual({ turnLimit: 4 })
  })

  it('ліміт ходів: після ФОРМУ останнього ходу нічия лідерів, ознака видна гравцям', () => {
    const { host, p } = twoPlayers()
    host.start({ victoryMode: 'majority', options: { turnLimit: 4 } })
    for (let i = 0; i < 20 && !host.state.winners.length; i++) host.forceResolve()
    expect(host.state.winners.sort()).toEqual(['P', 'Q'])
    expect(p.view.state.drawn).toBe(true)
  })

  it('налаштування й нічия переживають збереження та відновлення', () => {
    const { host } = twoPlayers()
    host.start({ victoryMode: 'last', options: { turnLimit: 4, removed: ['R'], startWeek: 30 } })
    const save = JSON.parse(JSON.stringify(host.snapshot()))
    const back = GameHost.restore(save, { map: testMap })
    expect(back.state.options).toEqual({ turnLimit: 4, removed: ['R'], startWeek: 30 })
    expect(back.state.victoryMode).toBe('last')
    expect(back.state.eliminated).toEqual(['R'])
    const drawn = GameHost.restore(JSON.parse(JSON.stringify({ ...save, state: { ...save.state, winners: ['P', 'Q'], drawn: true } })), { map: testMap })
    expect(drawn.state.drawn).toBe(true)
  })

  it('старе збереження без options читається', () => {
    const { host } = twoPlayers()
    host.start()
    const save = JSON.parse(JSON.stringify(host.snapshot()))
    delete save.state.options
    expect(GameHost.restore(save, { map: testMap }).state.options).toBeUndefined()
  })
})
