import { afterEach, describe, expect, it } from 'vitest'
import type { PlayerView } from '../shared/protocol'
import { decodeInvite } from '../shared/protocol'
import { NetSession, pickLanIp } from './session'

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
  const make = () => {
    let view: PlayerView | null = null
    const errors: string[] = []
    const s = new NetSession(
      (ch, p) => {
        if (ch === 'net:view') view = p as PlayerView | null
        else errors.push(String(p))
      },
      undefined,
      async () => ({ ok: true, publicIp: '127.0.0.1' })
    )
    sessions.push(s)
    return { s, view: () => view, errors }
  }

  it('хост створює гру, гравець приєднується за кодом, обоє грають хід', async () => {
    const host = make()
    const r = await host.s.hostGame({ name: 'Хост', password: 'pw', port: 0 })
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

  it('некоректний код запрошення дає зрозумілу помилку', async () => {
    const g = make()
    const j = await g.s.join({ invite: 'абракадабра', name: 'Х' })
    expect(j).toEqual({ ok: false, error: expect.stringContaining('DYP1-') })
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
