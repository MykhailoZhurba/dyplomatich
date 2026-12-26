import { describe, expect, it } from 'vitest'
import { CLOSE_HOST_OFFLINE, CLOSE_ROOM_FULL, MAX_FRAME, MAX_GUESTS, guestClosed, guestMessage, guestOpened, hostClosed, hostMessage, hostOpened, type Peers, type Sock } from './core'

class FakeSock implements Sock {
  sent: string[] = []
  closed: number | undefined
  send(text: string): void {
    this.sent.push(text)
  }
  close(code?: number): void {
    this.closed = code
  }
}

const room = (host?: FakeSock, guests: Record<string, FakeSock> = {}): Peers => ({
  host: () => host,
  guest: (id) => guests[id],
  guestCount: () => Object.keys(guests).length
})

describe('реле: гравці', () => {
  it('без хоста гравця відключають з кодом «хост не в мережі»', () => {
    const g = new FakeSock()
    expect(guestOpened(room(), g, 'a')).toBe(false)
    expect(g.closed).toBe(CLOSE_HOST_OFFLINE)
    guestMessage(room(), g, 'a', 'x')
    expect(g.closed).toBe(CLOSE_HOST_OFFLINE)
  })

  it('переповнена кімната відмовляє', () => {
    const host = new FakeSock()
    const guests = Object.fromEntries(Array.from({ length: MAX_GUESTS + 1 }, (_, i) => [`g${i}`, new FakeSock()]))
    const g = new FakeSock()
    expect(guestOpened(room(host, guests), g, 'new')).toBe(false)
    expect(g.closed).toBe(CLOSE_ROOM_FULL)
    expect(host.sent).toEqual([])
  })

  it('хост дізнається про вхід, повідомлення й вихід гравця', () => {
    const host = new FakeSock()
    const g = new FakeSock()
    const peers = room(host, { a: g })
    expect(guestOpened(peers, g, 'a', '1.2.3.4')).toBe(true)
    guestMessage(peers, g, 'a', 'привіт')
    guestClosed(peers, 'a')
    expect(host.sent.map((s) => JSON.parse(s))).toEqual([{ c: 'a', open: true, ip: '1.2.3.4' }, { c: 'a', m: 'привіт' }, { c: 'a', close: true }])
  })

  it('завеликий кадр закриває гравця і до хоста не йде', () => {
    const host = new FakeSock()
    const g = new FakeSock()
    guestMessage(room(host, { a: g }), g, 'a', 'x'.repeat(MAX_FRAME + 1))
    expect(g.closed).toBe(1009)
    expect(host.sent).toEqual([])
  })
})

describe('реле: хост', () => {
  it('пересилає текст гравцю і закриває його на прохання', () => {
    const g = new FakeSock()
    const peers = room(new FakeSock(), { a: g })
    hostMessage(peers, JSON.stringify({ c: 'a', m: 'стан' }))
    hostMessage(peers, JSON.stringify({ c: 'a', close: true }))
    expect(g.sent).toEqual(['стан'])
    expect(g.closed).toBe(1000)
  })

  it('сміття від хоста ігнорується', () => {
    const g = new FakeSock()
    const peers = room(new FakeSock(), { a: g })
    for (const bad of ['{зламано', 'null', '"a"', JSON.stringify({ c: '../a', m: 'x' }), JSON.stringify({ c: 'b', m: 'x' }), JSON.stringify({ c: 'a', m: 5 }), 'x'.repeat(MAX_FRAME + 1)]) {
      hostMessage(peers, bad)
    }
    expect(g.sent).toEqual([])
    expect(g.closed).toBeUndefined()
  })

  it('хост підключився знову: старе з’єднання витіснено, а гравців, яких він не знає, відключено', () => {
    const old = new FakeSock()
    const a = new FakeSock()
    hostOpened([old], [a])
    expect(old.closed).toBe(1012)
    expect(a.closed).toBe(CLOSE_HOST_OFFLINE)
  })

  it('хост пішов: усіх гравців відключено', () => {
    const a = new FakeSock()
    const b = new FakeSock()
    hostClosed([a, b])
    expect([a.closed, b.closed]).toEqual([CLOSE_HOST_OFFLINE, CLOSE_HOST_OFFLINE])
  })
})
