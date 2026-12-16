import { describe, expect, it } from 'vitest'
import { PROTOCOL_VERSION, type HostMsg, type PlayerView } from '../shared/protocol'
import { testMap } from '../core/testkit'
import { GameHost, type Conn } from './host'
import { MAX_SPECTATORS } from './hostSpectate'

class FakeConn implements Conn {
  msgs: HostMsg[] = []
  send(m: HostMsg): void {
    this.msgs.push(m)
  }
  get view(): PlayerView {
    return [...this.msgs].reverse().find((m): m is Extract<HostMsg, { t: 'view' }> => m.t === 'view')!.view
  }
  get lastError(): string | undefined {
    return [...this.msgs].reverse().find((m): m is Extract<HostMsg, { t: 'error' }> => m.t === 'error')?.message
  }
  get chats(): HostMsg[] {
    return this.msgs.filter((m) => m.t === 'chat')
  }
}

const join = (host: GameHost, name: string, power?: string, extra: object = {}) => {
  const c = new FakeConn()
  host.handle(c, { t: 'join', v: PROTOCOL_VERSION, name, password: 'pw', replay: true, ...extra })
  if (power) host.handle(c, { t: 'claim', power })
  return c
}

const twoPlayers = () => {
  const host = new GameHost({ map: testMap, password: 'pw', rng: () => 0 })
  return { host, p: join(host, 'Піт', 'P'), q: join(host, 'Кім', 'Q') }
}

describe('нічия за згодою (хост)', () => {
  it('голоси публічні, гра триває, доки не проголосували всі з гравцем; нейтральна держава не заважає', () => {
    const { host, p, q } = twoPlayers()
    host.start()
    host.handle(p, { t: 'draw', vote: true })
    expect(q.view.state.drawVotes).toEqual(['P'])
    expect(q.view.state.winners).toEqual([])
    host.handle(q, { t: 'draw', vote: true })
    expect(host.state.drawn).toBe(true)
    expect(p.view.state.winners).toEqual(['P', 'Q', 'R'])
    expect(host.snapshot().log).toContain('Нічия за згодою')
  })

  it('голос можна відкликати', () => {
    const { host, p, q } = twoPlayers()
    host.start()
    host.handle(p, { t: 'draw', vote: true })
    host.handle(p, { t: 'draw', vote: false })
    host.handle(q, { t: 'draw', vote: true })
    expect(host.state.winners).toEqual([])
    expect(host.state.drawVotes).toEqual(['Q'])
  })

  it('працює в будь-якій фазі, зокрема коли накази вже здано', () => {
    const { host, p, q } = twoPlayers()
    host.start()
    host.handle(p, { t: 'orders', orders: [] })
    host.handle(p, { t: 'draw', vote: true })
    host.handle(q, { t: 'draw', vote: true })
    expect(host.state.drawn).toBe(true)
    expect(host.state.turn).toBe(1)
  })

  it('голос переживає розрахунок фаз', () => {
    const { host, p } = twoPlayers()
    host.start()
    host.handle(p, { t: 'draw', vote: true })
    host.forceResolve()
    expect(host.state.turn).toBeGreaterThan(1)
    expect(host.state.drawVotes).toEqual(['P'])
  })

  it('до старту й без держави голос відхиляється', () => {
    const { host, p } = twoPlayers()
    host.handle(p, { t: 'draw', vote: true })
    expect(p.lastError).toMatch(/не розпочато/)
    host.start()
    const watcher = join(host, 'Хтось')
    host.handle(watcher, { t: 'draw', vote: true })
    expect(watcher.lastError).toMatch(/немає держави/)
  })

  it('після кінця гри голосів не приймаємо', () => {
    const { host, p, q } = twoPlayers()
    host.start()
    host.handle(p, { t: 'draw', vote: true })
    host.handle(q, { t: 'draw', vote: true })
    host.handle(p, { t: 'draw', vote: false })
    expect(p.lastError).toMatch(/завершено/)
    expect(host.state.drawn).toBe(true)
  })

  it('вибула держава не голосує, а її відсутність дозволяє решті завершити гру', () => {
    const { host, p, q } = twoPlayers()
    host.start()
    host.setState({ ...host.state, eliminated: ['Q'] })
    host.handle(q, { t: 'draw', vote: true })
    expect(q.lastError).toMatch(/Вибула/)
    host.handle(p, { t: 'draw', vote: true })
    expect(host.state.drawn).toBe(true)
    expect(host.state.winners).toEqual(['P', 'R'])
  })

  it('бот не пропонує, а приєднується після голосу людини, якщо не одноосібний лідер', () => {
    const host = new GameHost({ map: testMap, password: 'pw', rng: () => 0 })
    const p = join(host, 'Піт', 'P')
    host.setBot('Q', 'easy')
    host.start()
    expect(host.state.drawVotes).toBeUndefined()
    host.handle(p, { t: 'draw', vote: true })
    expect(host.state.drawn).toBe(true)
  })

  it('бот-лідер не погоджується; коли людина відкликає голос, бот теж', () => {
    const host = new GameHost({ map: testMap, password: 'pw', rng: () => 0 })
    const p = join(host, 'Піт', 'P')
    host.setBot('Q', 'easy')
    host.start()
    host.setState({ ...host.state, owners: { ...host.state.owners, p6: 'Q' } })
    host.handle(p, { t: 'draw', vote: true })
    expect(host.state.winners).toEqual([])
    expect(host.state.drawVotes).toEqual(['P'])
    host.setState({ ...host.state, owners: { ...host.state.owners, p6: null } })
    expect(host.state.drawn).toBe(true)
  })

  it('голоси переживають збереження', () => {
    const { host, p } = twoPlayers()
    host.start()
    host.handle(p, { t: 'draw', vote: true })
    const copy = GameHost.restore(JSON.parse(JSON.stringify(host.snapshot())), { map: testMap })
    expect(copy.state.drawVotes).toEqual(['P'])
  })
})

const spectate = (host: GameHost, name = 'Глядач') => join(host, name, undefined, { spectate: true })

/** Грає два ходи так, щоб позиція змінилася: у ході 2 армія P іде з p1 в p0 */
const playToTurn3 = (host: GameHost, p: FakeConn) => {
  host.forceResolve()
  const army = host.state.units.find((u) => u.owner === 'P')!
  host.handle(p, { t: 'orders', orders: [{ type: 'move', unit: army.id, to: 'p0' }] })
  host.forceResolve()
  while (host.state.turn < 3) host.forceResolve()
}

describe('глядачі', () => {
  it('приєднуються без держави й не можуть нічого змінити', () => {
    const { host, p } = twoPlayers()
    const s = spectate(host)
    expect(s.view.spectator).toBe(true)
    expect(s.view.yourPower).toBeNull()
    expect(p.view.players.find((x) => x.spectator)?.name).toBe('Глядач')
    for (const msg of [
      { t: 'claim', power: 'R' }, { t: 'draw', vote: true }, { t: 'chat', to: 'all', text: 'привіт' }
    ]) {
      host.handle(s, msg)
      expect(s.lastError, JSON.stringify(msg)).toBeTruthy()
    }
    expect(host.snapshot().players.find((x) => x.name === 'Глядач')?.power).toBeNull()
    host.start()
    const unit = host.state.units.find((u) => u.owner === 'P')!.id
    for (const msg of [
      { t: 'orders', orders: [] }, { t: 'retreats', choices: [] }, { t: 'form', builds: [], disbands: [] },
      { t: 'rename', unit, name: 'Х' }, { t: 'ally', action: 'propose', other: 'P' }, { t: 'help', bot: 'Q', unit },
      { t: 'chat', to: 'all', text: 'привіт' }
    ]) {
      host.handle(s, msg)
      expect(s.lastError, JSON.stringify(msg)).toBeTruthy()
    }
    expect(host.state.units.find((u) => u.id === unit)?.name).not.toBe('Х')
    // нікнейм змінювати можна
    host.handle(s, { t: 'setName', name: 'Новий' })
    expect(p.view.players.find((x) => x.spectator)?.name).toBe('Новий')
  })

  it('не отримують чату: ні нового, ні історії', () => {
    const { host, p, q } = twoPlayers()
    host.handle(p, { t: 'chat', to: 'all', text: 'до старту' })
    const s = spectate(host)
    host.start()
    host.handle(q, { t: 'chat', to: 'all', text: 'у грі' })
    host.handle(q, { t: 'chat', to: 'P', text: 'приватно' })
    expect(s.chats).toHaveLength(0)
    expect(p.chats.length).toBeGreaterThan(0)
  })

  it('бачать початок попереднього ходу, без наказів і журналу, поки гра йде', () => {
    const { host, p, q } = twoPlayers()
    host.start()
    const s = spectate(host)
    // до другого ходу бачать початок першого
    expect(s.view.state.turn).toBe(1)
    playToTurn3(host, p)
    host.handle(q, { t: 'orders', orders: [] })
    expect(host.state.turn).toBe(3)
    const live = host.state
    const seen = s.view.state
    expect(seen.turn).toBe(2)
    expect(seen.phase).toBe('move')
    expect(seen).not.toEqual(live)
    expect(seen.units.find((u) => u.owner === 'P')?.at).toBe('p1')
    expect(live.units.find((u) => u.owner === 'P')?.at).toBe('p0')
    expect(s.view.myOrders).toEqual([])
    expect(s.view.myBetray).toEqual([])
    expect(s.view.myForm).toBeNull()
    expect(s.view.submitted).toEqual([])
    expect(s.view.log).toEqual([])
    expect(s.view.replay).toBeUndefined()
    expect(s.view.replayReady).toBeUndefined()
    // гравець бачить живий стан
    expect(p.view.state.turn).toBe(3)
  })

  it('не бачать таємних союзів, ані чужих пропозицій', () => {
    const { host, p, q } = twoPlayers()
    host.start()
    const s = spectate(host)
    host.handle(p, { t: 'ally', action: 'propose', other: 'Q' })
    host.handle(q, { t: 'ally', action: 'accept', other: 'P' })
    host.forceResolve()
    expect(host.state.alliances).toHaveLength(1)
    expect(s.view.state.alliances).toEqual([])
    expect(s.view.state.proposals).toEqual([])
  })

  it('після кінця гри бачать усе наживо й можуть взяти запис', () => {
    const { host, p, q } = twoPlayers()
    host.start()
    const s = spectate(host)
    playToTurn3(host, p)
    host.handle(p, { t: 'draw', vote: true })
    host.handle(q, { t: 'draw', vote: true })
    expect(s.view.state.winners).toEqual(['P', 'Q', 'R'])
    expect(s.view.state.turn).toBe(host.state.turn)
    expect(s.view.state.units).toEqual(host.state.units)
    expect(s.view.replayReady).toBe(true)
    host.handle(s, { t: 'getReplay' })
    expect(s.msgs.some((m) => m.t === 'replayPart')).toBe(true)
    expect(s.view.log.length).toBeGreaterThan(0)
  })

  it('вибулий гравець лишається з живим видом', () => {
    const { host, p, q } = twoPlayers()
    host.start()
    playToTurn3(host, p)
    host.setState({ ...host.state, eliminated: ['Q'] })
    expect(q.view.state.turn).toBe(3)
    expect(q.view.spectator).toBeUndefined()
  })

  it('мають окремий ліміт: повна гра не заважає глядачам, а глядачі гравцям', () => {
    const host = new GameHost({ map: testMap, password: 'pw', maxPlayers: 2 })
    join(host, 'Піт', 'P')
    join(host, 'Кім', 'Q')
    const late = join(host, 'Третій')
    expect(late.lastError).toMatch(/заповнена/)
    for (let i = 0; i < MAX_SPECTATORS; i++) expect(spectate(host, `Г${i}`).lastError).toBeUndefined()
    expect(spectate(host, 'Зайвий').lastError).toMatch(/глядачів/)
    expect(host.snapshot().players.filter((x) => x.spectator)).toHaveLength(MAX_SPECTATORS)
  })

  it('після перепідключення за токеном лишаються глядачами, зі збереженням теж', () => {
    const { host } = twoPlayers()
    const s = spectate(host)
    const token = (s.msgs.find((m) => m.t === 'welcome') as Extract<HostMsg, { t: 'welcome' }>).token
    const back = join(host, 'Глядач', undefined, { token, spectate: true })
    expect(back.view.spectator).toBe(true)
    host.start()
    const copy = GameHost.restore(JSON.parse(JSON.stringify(host.snapshot())), { map: testMap })
    const again = join(copy, 'Глядач', undefined, { token })
    expect(again.view.spectator).toBe(true)
    expect(again.view.yourPower).toBeNull()
  })

  it('до старту можна передумати: той самий токен міняє роль', () => {
    const { host } = twoPlayers()
    const s = spectate(host)
    const token = (s.msgs.find((m) => m.t === 'welcome') as Extract<HostMsg, { t: 'welcome' }>).token
    const asPlayer = join(host, 'Глядач', 'R', { token })
    expect(asPlayer.view.spectator).toBeUndefined()
    expect(asPlayer.view.yourPower).toBe('R')
    host.start()
    // у грі роль уже не змінити
    const late = join(host, 'Глядач', undefined, { token, spectate: true })
    expect(late.view.yourPower).toBe('R')
    expect(late.view.spectator).toBeUndefined()
  })
})
