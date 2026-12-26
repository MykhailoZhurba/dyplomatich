import WebSocket, { WebSocketServer } from 'ws'
import { afterEach, describe, expect, it } from 'vitest'
import { guestClosed, guestMessage, guestOpened, hostClosed, hostMessage, hostOpened, type Peers } from '../relay/core'
import { testMap } from '../core/testkit'
import { decodeInvite, encodeInvite, isRelayUrl } from '../shared/protocol'
import { GameClient } from './client'
import { GameHost } from './host'
import { NetSession } from './session'
import { connectRelay, type RelayLink } from './relayHost'

const until = async (cond: () => boolean, ms = 3000) => {
  const t = Date.now()
  while (!cond()) {
    if (Date.now() - t > ms) throw new Error('час очікування вичерпано')
    await new Promise((r) => setTimeout(r, 10))
  }
}

/** Реле в пам'яті: той самий core.ts, що й у Cloudflare, але на ws у тесті */
async function fakeRelay() {
  let hostSock: WebSocket | undefined
  const guests = new Map<string, WebSocket>()
  let n = 0
  const peers: Peers = { host: () => hostSock, guest: (id) => guests.get(id), guestCount: () => guests.size }
  const wss = new WebSocketServer({ port: 0, host: '127.0.0.1' })
  await new Promise((r) => wss.once('listening', r))
  wss.on('connection', (ws, req) => {
    if (new URL(req.url ?? '', 'http://x').searchParams.get('key')) {
      hostOpened(hostSock ? [hostSock] : [], [...guests.values()])
      hostSock = ws
      ws.on('message', (d) => hostMessage(peers, d.toString()))
      ws.on('close', () => {
        if (hostSock !== ws) return
        hostSock = undefined
        hostClosed([...guests.values()])
      })
      return
    }
    const id = `g${++n}`
    if (!guestOpened(peers, ws, id, '10.0.0.' + n)) return
    guests.set(id, ws)
    ws.on('message', (d) => guestMessage(peers, ws, id, d.toString()))
    ws.on('close', () => {
      guests.delete(id)
      guestClosed(peers, id)
    })
  })
  return { url: `ws://127.0.0.1:${(wss.address() as { port: number }).port}`, close: () => new Promise<void>((r) => wss.close(() => r())), wss, kill: () => hostSock?.terminate(), hostUp: () => hostSock?.readyState === 1, host: () => hostSock }
}

describe('гра через реле', () => {
  const closers: (() => void | Promise<void>)[] = []
  afterEach(async () => {
    for (const c of closers.splice(0).reverse()) await c()
  })
  const setup = async (beatMs?: number) => {
    const relay = await fakeRelay()
    closers.push(() => relay.close())
    const host = new GameHost({ map: testMap, password: 'pw' })
    const link: RelayLink = await connectRelay(host, relay.url, 'room12345', 'key-key-key-key-key', 8000, beatMs)
    closers.push(() => link.close())
    const client = (): GameClient => {
      const c = new GameClient()
      closers.push(() => c.close())
      return c
    }
    return { relay, host, invite: { host: '', port: 0, password: 'pw', relay: { url: relay.url, room: 'room12345' } }, client }
  }

  it('двоє гравців грають хід через реле, чужі накази приховані', async () => {
    const { host, invite, client } = await setup()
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
    await until(() => b.view?.submitted.includes('P') === true)
    expect(JSON.stringify(b.view)).not.toContain('"to":"p0"')
    b.submitOrders([])
    await until(() => a.view?.state.turn === 2)
  })

  it('неправильний пароль дає помилку, а хост офлайн дає зрозуміле повідомлення', async () => {
    const { relay, invite, client } = await setup()
    await expect(client().connect({ ...invite, password: 'x' }, 'Хтось')).rejects.toThrow(/пароль/)
    relay.kill()
    await until(() => !relay.hostUp())
    await expect(client().connect(invite, 'Хтось')).rejects.toThrow(/Хост зараз не в мережі/)
  })

  it('кінець з’єднання хоста: гравці чекають, хост сам підключається знову, і гравці повертаються тими самими', async () => {
    const { relay, invite, client } = await setup()
    const a = client()
    await a.connect(invite, 'Піт')
    const id = a.view?.you
    const lost = new Promise<void>((r) => (a['events'].onReconnecting = () => r()))
    let closed = false
    a['events'].onClose = () => (closed = true)
    relay.kill()
    await lost
    await until(() => relay.hostUp(), 5000)
    await until(() => a.view?.players.find((p) => p.id === id)?.connected === true && a.view.you === id, 8000)
    expect(closed).toBe(false)
  }, 15_000)

  it('зв’язок хоста з реле тихо завис: хост це помічає, підключається знову, і гра йде далі', async () => {
    const { relay, invite, client } = await setup(60)
    const a = client()
    let lost = 0
    a['events'].onReconnecting = () => lost++
    await a.connect(invite, 'Піт')
    const old = relay.host()!
    // реле більше не читає цей сокет, але й не закриває його: так виглядає зміна Wi-Fi чи сон ПК
    old.pause()
    closers.push(() => old.terminate())
    await until(() => lost > 0 && a['ws']?.readyState === WebSocket.OPEN, 5000)
    expect(relay.host()).not.toBe(old)
    a.setName('Петро')
    await until(() => a.view?.players[0]?.name === 'Петро')
  }, 15_000)

  it('гравця, якого хост після перепідключення не знає, хост просить зайти знову', async () => {
    const { relay } = await setup()
    const frames: string[] = []
    relay.host()!.on('message', (d) => frames.push(d.toString()))
    relay.host()!.send(JSON.stringify({ c: 'g99', m: '{"t":"setName","name":"x"}' }))
    await until(() => frames.length > 0)
    expect(JSON.parse(frames[0]!)).toEqual({ c: 'g99', close: true })
  })

  it('чужинець без пароля не може вибити хоста великим повідомленням', async () => {
    const { relay, invite, client } = await setup()
    const a = client()
    let lost = 0
    a['events'].onReconnecting = () => lost++
    await a.connect(invite, 'Піт')
    const old = relay.host()
    for (const ch of ['€', '\u0001']) {
      const evil = new WebSocket(`${relay.url}/room/room12345`)
      await new Promise((r) => evil.once('open', r))
      evil.send(ch.repeat(70 * 1024))
      evil.close()
      await new Promise((r) => evil.once('close', r))
    }
    a.setName('Петро')
    await until(() => a.view?.players.some((p) => p.name === 'Петро') === true)
    expect(relay.host()).toBe(old)
    expect(lost).toBe(0)
  })

  it('NetSession створює гру через реле й дає код DYP2 без UPnP', async () => {
    const relay = await fakeRelay()
    closers.push(() => relay.close())
    const open = async () => {
      throw new Error('UPnP не мав викликатися')
    }
    const s = new NetSession(() => undefined, testMap, open)
    const r = await s.hostGame({ name: 'Хост', relay: relay.url })
    closers.push(() => s.leave())
    expect(r.ok && r.invite.startsWith('DYP2-')).toBe(true)
    expect(r.ok && r.upnp).toBe(false)
    const bad = await s.hostGame({ name: 'Хост', relay: 'http://evil.example' })
    expect(bad.ok).toBe(false)
  })
})

describe('код запрошення з реле', () => {
  it('кодується й читається назад', () => {
    const invite = { host: '', port: 0, password: 'pw', relay: { url: 'wss://r.example.workers.dev', room: 'abcdefgh12' } }
    expect(decodeInvite(encodeInvite(invite))).toEqual(invite)
  })

  it('відхиляє небезпечні адреси реле й кімнати', () => {
    expect(isRelayUrl('wss://r.example.workers.dev')).toBe(true)
    expect(isRelayUrl('ws://127.0.0.1:8787')).toBe(true)
    for (const bad of ['ws://evil.example', 'https://a.b', 'wss://a.b/path', 'wss://u:p@a.b', 'wss://a.b?x=1', 42]) expect(isRelayUrl(bad)).toBe(false)
    const badRoom = encodeInvite({ host: '', port: 0, password: 'p', relay: { url: 'wss://a.b', room: '../x' } })
    expect(decodeInvite(badRoom)).toBeNull()
  })
})
