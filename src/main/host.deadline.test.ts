import { describe, expect, it } from 'vitest'
import { PROTOCOL_VERSION, type HostMsg, type PlayerView } from '../shared/protocol'
import { testMap } from '../core/testkit'
import type { Timers } from './deadline'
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

/** Годинник і таймери, якими керує тест */
function clockKit() {
  let time = 5_000_000
  let seq = 0
  const pending = new Map<number, { at: number; fn: () => void }>()
  const timers: Timers = {
    set: (fn, ms) => {
      pending.set(++seq, { at: time + ms, fn })
      return seq
    },
    clear: (h) => void pending.delete(h as number)
  }
  const advance = (ms: number) => {
    time += ms
    for (const [id, p] of [...pending]) {
      if (p.at <= time) {
        pending.delete(id)
        p.fn()
      }
    }
  }
  return { now: () => time, timers, advance, pending }
}

const setup = () => {
  const kit = clockKit()
  const host = new GameHost({ map: testMap, password: 'pw', rng: () => 0, now: kit.now, timers: kit.timers })
  const join = (name: string, power: string) => {
    const c = new FakeConn()
    host.handle(c, { t: 'join', v: PROTOCOL_VERSION, name, password: 'pw' })
    host.handle(c, { t: 'claim', power })
    return c
  }
  const p = join('Піт', 'P')
  const q = join('Кім', 'Q')
  host.start()
  return { host, p, q, kit }
}

const holdAll = (host: GameHost, conn: FakeConn, power: string) => {
  const orders = host.state.units.filter((u) => u.owner === power).map((u) => ({ type: 'hold' as const, unit: u.id }))
  host.handle(conn, { t: 'orders', orders })
}

const HOUR = 3600_000

describe('дедлайн фази на хості', () => {
  it('до старту дедлайн поставити не можна', () => {
    const host = new GameHost({ map: testMap, password: 'pw' })
    expect(() => host.setDeadline(Date.now() + HOUR)).toThrow('Гру ще не розпочато')
  })

  it('без дедлайну у вигляді його немає, годинник хоста є завжди', () => {
    const { p, kit } = setup()
    expect(p.view.deadline).toBeUndefined()
    expect(p.view.hostNow).toBe(kit.now())
  })

  it('усі гравці бачать дедлайн і годинник хоста', () => {
    const { host, p, q, kit } = setup()
    host.setDeadline(kit.now() + 2 * HOUR, false)
    for (const c of [p, q]) {
      expect(c.view.deadline).toEqual({ at: kit.now() + 2 * HOUR, auto: false })
      expect(c.view.hostNow).toBe(kit.now())
    }
  })

  it('пише в журнал, коли ставить і скидає', () => {
    const { host, p, kit } = setup()
    host.setDeadline(kit.now() + 90 * 60_000, true, true)
    expect(p.view.log.at(-1)).toBe('Хост встановив дедлайн фази: через 1:30, автоматичний розрахунок, повтор щофази')
    host.setDeadline(null)
    expect(p.view.log.at(-1)).toBe('Хост скасував дедлайн фази')
    expect(p.view.deadline).toBeUndefined()
  })

  it('минуле й надто далеке відхиляє', () => {
    const { host, kit } = setup()
    expect(() => host.setDeadline(kit.now() - 1)).toThrow('Дедлайн має бути в майбутньому')
    expect(() => host.setDeadline(kit.now() + 40 * 24 * HOUR)).toThrow('не більше 30 діб')
  })

  it('з автозрахунком після часу хід рахується сам, а дедлайн зникає', () => {
    const { host, p, kit } = setup()
    host.setDeadline(kit.now() + HOUR, true)
    const before = host.state
    kit.advance(HOUR - 1)
    expect(host.state).toBe(before)
    kit.advance(1)
    expect(host.state).not.toBe(before)
    expect(p.view.log).toContain('Дедлайн фази минув, хід пораховано автоматично')
    expect(p.view.deadline).toBeUndefined()
  })

  it('без автозрахунку час нічого не рахує, дедлайн лишається', () => {
    const { host, p, kit } = setup()
    host.setDeadline(kit.now() + HOUR, false)
    const before = host.state
    kit.advance(2 * HOUR)
    expect(host.state).toBe(before)
    expect(p.view.deadline?.at).toBeLessThan(kit.now())
  })

  it('нова фаза без повтору скидає дедлайн', () => {
    const { host, p, q, kit } = setup()
    host.setDeadline(kit.now() + HOUR, true)
    holdAll(host, p, 'P')
    holdAll(host, q, 'Q')
    expect(host.state.turn).toBe(2)
    expect(p.view.deadline).toBeUndefined()
    kit.advance(2 * HOUR)
    expect(p.view.log).not.toContain('Дедлайн фази минув, хід пораховано автоматично')
  })

  it('з повтором нова фаза дістає той самий інтервал', () => {
    const { host, p, q, kit } = setup()
    host.setDeadline(kit.now() + HOUR, true, true)
    kit.advance(HOUR / 2)
    holdAll(host, p, 'P')
    holdAll(host, q, 'Q')
    expect(p.view.deadline).toEqual({ at: kit.now() + HOUR, auto: true })
    expect(host.state.turn).toBe(2)
  })

  it('зберігається у збереженні й відновлюється', () => {
    const { host, kit } = setup()
    host.setDeadline(kit.now() + HOUR, true, true)
    const save = JSON.parse(JSON.stringify(host.snapshot()))
    expect(save.deadline).toEqual({ at: kit.now() + HOUR, auto: true, repeatMs: HOUR })
    const kit2 = { ...clockKit() }
    const back = GameHost.restore({ ...save, deadline: { ...save.deadline, at: kit2.now() + HOUR } }, { map: testMap, now: kit2.now, timers: kit2.timers })
    expect(back.snapshot().deadline?.auto).toBe(true)
    expect(kit2.pending.size).toBe(1)
  })

  it('збереження без дедлайну читається (старі партії)', () => {
    const { host } = setup()
    const save = JSON.parse(JSON.stringify(host.snapshot()))
    expect('deadline' in save).toBe(false)
    const back = GameHost.restore(save, { map: testMap })
    expect(back.snapshot().deadline).toBeUndefined()
  })

  it('минулий дедлайн після відновлення не рахує хід сам', () => {
    const { host, kit } = setup()
    host.setDeadline(kit.now() + HOUR, true)
    const save = JSON.parse(JSON.stringify(host.snapshot()))
    const later = clockKit()
    const back = GameHost.restore({ ...save, deadline: { at: later.now() - 1000, auto: true } }, { map: testMap, now: later.now, timers: later.timers })
    expect(back.snapshot().deadline).toEqual({ at: later.now() - 1000, auto: false })
    expect(later.pending.size).toBe(0)
  })

  it('stop гасить таймер', () => {
    const { host, kit } = setup()
    host.setDeadline(kit.now() + HOUR, true)
    host.stop()
    expect(kit.pending.size).toBe(0)
  })
})
