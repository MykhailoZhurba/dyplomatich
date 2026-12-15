import { afterEach, describe, expect, it } from 'vitest'
import type { PlayerView } from '../shared/protocol'
import { decodeInvite } from '../shared/protocol'
import { NetSession, memoryStore, pickLanIp, fetchPublicIp, type SessionStore } from './session'

const until = async (cond: () => boolean, ms = 3000) => {
  const t = Date.now()
  while (!cond()) {
    if (Date.now() - t > ms) throw new Error('час очікування вичерпано')
    await new Promise((r) => setTimeout(r, 10))
  }
}

describe('мережева сесія застосунку (хост + клієнт)', () => {
  const sessions: NetSession[] = []
  afterEach(async () => {
    for (const s of sessions.splice(0)) await s.leave()
  })
  const make = (store: SessionStore = memoryStore()) => {
    let view: PlayerView | null = null
    const errors: string[] = []
    const s = new NetSession(
      (ch, p) => {
        if (ch === 'net:view') view = p as PlayerView | null
        else errors.push(String(p))
      },
      undefined,
      async () => ({ ok: true, publicIp: '127.0.0.1' }),
      async () => undefined,
      store
    )
    sessions.push(s)
    return { s, view: () => view, errors }
  }

  it('хост створює гру, гравець приєднується за кодом, обоє грають хід', async () => {
    const host = make()
    const r = await host.s.hostGame({ name: 'Хост', password: 'pw', port: 0, mapId: 'demo' })
    expect(r.ok).toBe(true)
    if (!r.ok) return
    expect(decodeInvite(r.invite)?.password).toBe('pw')

    const guest = make()
    expect((await guest.s.join({ invite: r.invite, name: 'Гість' })).ok).toBe(true)
    host.s.claim('P')
    guest.s.claim('Q')
    await until(() => guest.view()?.players.filter((p) => p.power).length === 2)
    host.s.start()
    await until(() => guest.view()?.started === true)

    const q = guest.view()!.state.units.find((u) => u.owner === 'Q')!
    const p = host.view()!.state.units.find((u) => u.owner === 'P')!
    host.s.orders([{ type: 'hold', unit: p.id }], [])
    await until(() => guest.view()!.submitted.includes('P'))
    expect(JSON.stringify(guest.view())).not.toContain(`"unit":"${p.id}"`) // чужі накази гравець не бачить
    guest.s.orders([{ type: 'hold', unit: q.id }], [])
    await until(() => host.view()!.state.phase !== 'move' || host.view()!.state.turn > 1)
  })

  it('розпочата гра зберігається, і хост продовжує її з тим самим кодом, а гравці повертаються до своїх держав', async () => {
    const hostStore = memoryStore()
    const guestStore = memoryStore()
    const host = make(hostStore)
    expect(host.s.savedGame()).toBeNull()
    const r = await host.s.hostGame({ name: 'Хост', password: 'pw', port: 0, mapId: 'demo' })
    if (!r.ok) throw new Error(r.error)
    const guest = make(guestStore)
    await guest.s.join({ invite: r.invite, name: 'Гість' })
    host.s.claim('P')
    guest.s.claim('Q')
    await until(() => guest.view()?.players.filter((p) => p.power).length === 2)
    expect(host.s.savedGame()).toBeNull() // лобі не зберігається
    host.s.start()
    await until(() => guest.view()?.started === true)
    await until(() => host.s.savedGame()?.turn === 1)

    // Хост закрив застосунок, потім продовжив гру
    await host.s.leave()
    await guest.s.leave()
    const again = make(hostStore)
    const r2 = await again.s.resumeGame({ name: 'Хост' })
    if (!r2.ok) throw new Error(r2.error)
    await until(() => again.view()?.yourPower === 'P')
    expect(again.view()?.started).toBe(true)
    const back = make(guestStore)
    expect((await back.s.join({ invite: r2.invite, name: 'Гість' })).ok).toBe(true)
    await until(() => back.view()?.yourPower === 'Q')
  })

  it('некоректний код запрошення дає зрозумілу помилку', async () => {
    const g = make()
    const j = await g.s.join({ invite: 'абракадабра', name: 'Х' })
    expect(j).toEqual({ ok: false, error: expect.stringContaining('DYP1-') })
  })

  it('адмін-виклики працюють лише в хоста', async () => {
    const host = make()
    expect(host.s.adminInfo()).toBeNull()
    expect(host.s.adminEdit({ t: 'remove', unit: 'u1' })).toEqual({ ok: false, error: expect.stringContaining('хост') })
    expect(host.s.rollback(1, 'move').ok).toBe(false)
    const r = await host.s.hostGame({ name: 'Хост', password: 'pw', port: 0, mapId: 'demo' })
    if (!r.ok) throw new Error(r.error)
    host.s.claim('P')
    host.s.start()
    await until(() => host.view()?.started === true)
    expect(host.s.adminInfo()?.rollback).toEqual([{ turn: 1, phase: 'move' }])
    expect(host.s.adminEdit({ t: 'remove', unit: 'nope' })).toEqual({ ok: false, error: 'Такого юніта немає' })
    expect(host.s.rollback(1, 'move')).toEqual({ ok: true })

    const guest = make()
    expect((await guest.s.join({ invite: r.invite, name: 'Гість' })).ok).toBe(true)
    expect(guest.s.adminInfo()).toBeNull()
    expect(guest.s.adminEdit({ t: 'remove', unit: 'u1' }).ok).toBe(false)
    expect(guest.s.rollback(1, 'move').ok).toBe(false)
  })
})

describe('адреса в локальній мережі', () => {
  const nic = (address: string) => [{ family: 'IPv4', internal: false, address }]

  it('віддає перевагу домашній мережі й пропускає VPN-адаптери', () => {
    expect(
      pickLanIp({ 'Radmin VPN': nic('26.55.152.173'), NordLynx: nic('10.5.0.2'), 'Wi-Fi': nic('192.168.8.66'), Loopback: [{ family: 'IPv4', internal: true, address: '127.0.0.1' }] })
    ).toBe('192.168.8.66')
  })

  it('без домашньої мережі бере 10.x чи 172.16–31.x, а не публічні й VPN-діапазони', () => {
    expect(pickLanIp({ Ethernet: nic('172.20.1.5'), Other: nic('26.1.1.1') })).toBe('172.20.1.5')
    expect(pickLanIp({ Ethernet: nic('26.1.1.1') })).toBe('127.0.0.1')
  })
})

describe('публічна адреса, коли UPnP не вдався', () => {
  const failed = async () => ({ ok: false as const, advice: 'немає UPnP' })

  it('кладе знайдену публічну адресу в код запрошення', async () => {
    const s = new NetSession(() => undefined, undefined, failed, async () => '203.0.113.7')
    const r = await s.hostGame({ name: 'Хост', port: 0 })
    await s.leave()
    expect(r.ok && decodeInvite(r.invite)?.host).toBe('203.0.113.7')
    expect(r.ok && r.upnp).toBe(false)
    expect(r.ok && r.advice).toContain('203.0.113.7')
  })

  it('без публічної адреси лишає локальну і пояснює це', async () => {
    const s = new NetSession(() => undefined, undefined, failed, async () => undefined)
    const r = await s.hostGame({ name: 'Хост', port: 0 })
    await s.leave()
    expect(r.ok && r.advice).toContain('локальній мережі')
  })

  it('fetchPublicIp повертає undefined, коли сервіс недоступний', async () => {
    expect(await fetchPublicIp('http://127.0.0.1:1')).toBeUndefined()
  })
})
