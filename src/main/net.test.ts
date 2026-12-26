import { createServer } from 'node:net'
import { afterEach, describe, expect, it } from 'vitest'
import { testMap } from '../core/testkit'
import type { PlayerView } from '../shared/protocol'
import { GameClient } from './client'
import { GameHost } from './host'
import { listen, type Listening } from './wsHost'

const until = async (cond: () => boolean, ms = 3000) => {
  const t = Date.now()
  while (!cond()) {
    if (Date.now() - t > ms) throw new Error('час очікування вичерпано')
    await new Promise((r) => setTimeout(r, 10))
  }
}

describe('вебсокет між хостом і клієнтами', () => {
  const closers: (() => void | Promise<void>)[] = []
  afterEach(async () => {
    for (const c of closers.splice(0)) await c()
  })

  const server = async () => {
    const host = new GameHost({ map: testMap, password: 'pw' })
    const srv: Listening = await listen(host, 0, '127.0.0.1')
    closers.push(() => srv.close())
    return { host, invite: { host: '127.0.0.1', port: srv.port, password: 'pw' } }
  }
  const client = (): GameClient => {
    const c = new GameClient()
    closers.push(() => c.close())
    return c
  }

  it('двоє гравців грають хід: накази ховаються, результат бачать обидва', async () => {
    const { host, invite } = await server()
    const a = client()
    const b = client()
    await a.connect(invite, 'Піт')
    await b.connect(invite, 'Кім')
    a.claim('P')
    b.claim('Q')
    await until(() => a.view?.players.filter((p) => p.power).length === 2)
    host.start()
    await until(() => a.view?.started === true)
    a.submitOrders([{ type: 'move', unit: 'u1', to: 'p0' }])
    await until(() => (b.view as PlayerView).submitted.includes('P'))
    expect(JSON.stringify(b.view)).not.toContain('"to":"p0"')
    b.submitOrders([])
    await until(() => a.view?.state.turn === 2)
    expect(b.view?.state.units.find((u) => u.id === 'u1')?.at).toBe('p0')
  })

  it('неправильний пароль дає зрозумілу помилку', async () => {
    const { invite } = await server()
    await expect(client().connect({ ...invite, password: 'x' }, 'Хтось')).rejects.toThrow(/пароль/)
  })

  it('недоступний хост дає пораду відкрити порт', async () => {
    await expect(client().connect({ host: '127.0.0.1', port: 1, password: 'pw' }, 'Хтось', 1500)).rejects.toThrow(/порт/)
  })

  it('після обриву клієнт сам повертається до гри тим самим гравцем', async () => {
    const host = new GameHost({ map: testMap, password: 'pw' })
    const srv = await listen(host, 0, '127.0.0.1')
    const invite = { host: '127.0.0.1', port: srv.port, password: 'pw' }
    let reconnecting = 0
    let closed = 0
    const a = new GameClient({ onReconnecting: () => reconnecting++, onClose: () => closed++ }, [50, 50, 50, 50, 50])
    closers.push(() => a.close())
    await a.connect(invite, 'Піт')
    a.claim('P')
    await until(() => a.view?.yourPower === 'P')
    const id = a.view?.you
    await srv.close() // хост на мить зник
    await until(() => reconnecting > 0)
    const back = await listen(host, srv.port, '127.0.0.1')
    closers.push(() => back.close())
    await until(() => a.view?.you === id && a.view?.players.find((p) => p.id === id)?.connected === true)
    expect(a.view?.yourPower).toBe('P')
    expect(closed).toBe(0)
  })

  it('дія під час перепідключення не валить програму, а повідомляє, що зв’язку немає', async () => {
    const host = new GameHost({ map: testMap, password: 'pw' })
    const srv = await listen(host, 0, '127.0.0.1')
    const errors: string[] = []
    let reconnecting = 0
    const a = new GameClient({ onReconnecting: () => reconnecting++, onError: (code) => errors.push(code) }, [20, 60_000])
    closers.push(() => a.close())
    await a.connect({ host: '127.0.0.1', port: srv.port, password: 'pw' }, 'Піт')
    await srv.close()
    // сервер, що приймає з'єднання, але мовчить: нова спроба надовго лишається в стані «з'єднуюся»
    const silent = createServer().listen(srv.port, '127.0.0.1')
    closers.push(() => void silent.close())
    await until(() => reconnecting > 0)
    a.claim('P')
    await until(() => a['ws']?.readyState === 0)
    a.claim('P')
    expect(errors).toEqual(['offline', 'offline'])
  })

  it('перепідключення з токеном повертає гравця', async () => {
    const { invite } = await server()
    const a = client()
    await a.connect(invite, 'Піт')
    a.claim('P')
    await until(() => a.view?.yourPower === 'P')
    const id = a.view?.you
    a.close()
    const again = client()
    again.token = a.token
    await again.connect(invite, 'Піт')
    await until(() => again.view?.yourPower === 'P')
    expect(again.view?.you).toBe(id)
  })
})
