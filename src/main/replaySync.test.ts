import { gzipSync } from 'node:zlib'
import { describe, expect, it } from 'vitest'
import type { ReplayFrame } from '../core'
import { MAX_FRAME } from '../relay/core'
import { MAPS } from '../shared/maps'
import { MAX_MAP_PARTS, PROTOCOL_VERSION, parseClientMsg, parseReplayPart, type HostMsg } from '../shared/protocol'
import { CHAT_HISTORY_BATCH, GameHost, type Conn } from './host'
import { ChunkAssembler, CORRUPT_REPLAY, decodeReplay, ReplayAssembler } from './mapSync'

class FakeConn implements Conn {
  msgs: HostMsg[] = []
  send(m: HostMsg): void {
    this.msgs.push(m)
  }
  of<T extends HostMsg['t']>(t: T): Extract<HostMsg, { t: T }>[] {
    return this.msgs.filter((m): m is Extract<HostMsg, { t: T }> => m.t === t)
  }
  get lastError(): Extract<HostMsg, { t: 'error' }> | undefined {
    return this.of('error').at(-1)
  }
  get view() {
    return this.of('view').at(-1)!.view
  }
}

const join = (host: GameHost, replay: boolean, extra: object = {}) => {
  const c = new FakeConn()
  host.handle(c, { t: 'join', v: PROTOCOL_VERSION, name: 'Гість', password: 'pw', ...(replay ? { replay: true as const } : {}), ...extra })
  return c
}

/** Партія семи ботів на Європі до перемоги; повертає хост і годинник, яким можна рухати */
function botGame() {
  let clock = 0
  const pack = MAPS['europe']!
  const host = new GameHost({ map: pack.map, mapId: 'europe', view: pack.view, password: 'pw', rng: () => 0.5, now: () => clock })
  for (const p of pack.map.powers) host.setBot(p, 'easy')
  const finish = () => {
    // союзники не захоплюють землю один одного, тож партія ботів може не завершитися сама: ліміт ходів гарантує кінець
    host.start({ victoryMode: 'majority', options: { turnLimit: 30 } })
    for (let i = 0; i < 400 && !host.state.winners.length; i++) host.forceResolve()
    return host.state.winners.length > 0
  }
  return { host, finish, advance: (ms: number) => (clock += ms) }
}

const relayFrame = (m: HostMsg) => JSON.stringify({ c: 'x', m: JSON.stringify(m) }).length

describe('запис партії через реле', () => {
  it('кожне повідомлення хоста новому клієнту вміщується в кадр реле', () => {
    const { host, finish } = botGame()
    const c = join(host, true)
    expect(finish()).toBe(true)
    host.handle(c, { t: 'getReplay' })
    expect(c.of('replayPart').length).toBeGreaterThanOrEqual(1)
    expect(c.view.replay).toBeUndefined()
    expect(c.view.replayReady).toBe(true)
    for (const m of c.msgs) expect(relayFrame(m)).toBeLessThanOrEqual(MAX_FRAME)
  })

  it('запис, зібраний із шматків, збігається з записом хоста', () => {
    const { host, finish } = botGame()
    const c = join(host, true)
    finish()
    // довгий запис, щоб вийшло кілька шматків: кадри з нестисливими id
    const last = host.frames.at(-1)!
    host.frames = Array.from({ length: 400 }, (_, i) => ({ ...last, turn: i, units: last.units.map((u, j) => ({ ...u, id: `u${((i + 1) * 7919 * (j + 3)) % 100003}x${(i * 31 + j * 17) % 9973}`, at: `${((i + 3) * 104729 + j * 7) % 1000003}` })) }))
    host.handle(c, { t: 'getReplay' })
    expect(c.of('replayPart').length).toBeGreaterThan(1)
    for (const m of c.msgs) expect(relayFrame(m)).toBeLessThanOrEqual(MAX_FRAME)
    const asm = new ReplayAssembler()
    let frames: ReplayFrame[] | null = null
    for (const p of [...c.of('replayPart')].reverse()) frames = asm.add(p) ?? frames
    expect(frames).toEqual(JSON.parse(JSON.stringify(host.frames)))
  })

  it('getReplay до кінця гри дає помилку', () => {
    const { host } = botGame()
    const c = join(host, true)
    host.handle(c, { t: 'getReplay' })
    expect(c.lastError?.code).toBe('wrong_phase')
    expect(c.of('replayPart')).toHaveLength(0)
  })

  it('повторний getReplay раніше за 10 с відхиляється, пізніше проходить', () => {
    const { host, finish, advance } = botGame()
    const c = join(host, true)
    finish()
    host.handle(c, { t: 'getReplay' })
    const n = c.of('replayPart').length
    host.handle(c, { t: 'getReplay' })
    expect(c.lastError?.code).toBe('not_allowed')
    expect(c.of('replayPart')).toHaveLength(n)
    advance(10_001)
    host.handle(c, { t: 'getReplay' })
    expect(c.of('replayPart')).toHaveLength(n * 2)
  })

  it('старий клієнт без прапорця отримує запис у view', () => {
    const { host, finish } = botGame()
    const c = join(host, false)
    finish()
    expect(c.view.replay?.length).toBe(host.frames.length)
    expect(c.view.replayReady).toBeUndefined()
  })

  it('історія чату з 500 повідомлень приходить пачками', () => {
    const pack = MAPS['europe']!
    // обхід ліміту швидкості: годинник просувається разом із повідомленнями
    let clock = 0
    const h2 = new GameHost({ map: pack.map, mapId: 'europe', view: pack.view, password: 'pw', now: () => clock })
    const w = join(h2, true)
    h2.handle(w, { t: 'claim', power: pack.map.powers[0]! })
    for (let i = 0; i < 500; i++) {
      clock += 5000
      h2.handle(w, { t: 'chat', to: 'all', text: `${i} ${'я'.repeat(480)}` })
    }
    const late = join(h2, true)
    const batches = late.of('chat')
    expect(batches).toHaveLength(500 / CHAT_HISTORY_BATCH)
    for (const b of batches) {
      expect(b.messages.length).toBeLessThanOrEqual(CHAT_HISTORY_BATCH)
      expect(relayFrame(b)).toBeLessThanOrEqual(MAX_FRAME)
    }
    expect(batches.flatMap((b) => b.messages)).toHaveLength(500)
  })
})

describe('розбір повідомлень запису', () => {
  it('parseClientMsg пропускає getReplay і прапорець replay', () => {
    expect(parseClientMsg({ t: 'getReplay' })).toEqual({ t: 'getReplay' })
    expect(parseClientMsg({ t: 'join', v: 2, name: 'a', password: '', replay: true })).toMatchObject({ replay: true })
    expect(parseClientMsg({ t: 'join', v: 2, name: 'a', password: '', replay: 'yes' })).not.toHaveProperty('replay')
  })

  it.each([
    { i: 0, n: 0, data: 'AA==' },
    { i: 1, n: 1, data: 'AA==' },
    { i: -1, n: 2, data: 'AA==' },
    { i: 0, n: MAX_MAP_PARTS + 1, data: 'AA==' },
    { i: 0, n: 1, data: '' },
    { i: 0, n: 1, data: '!!!' },
    { i: 0, n: 1, data: 'A'.repeat(50_000) },
    { i: 0.5, n: 1, data: 'AA==' }
  ])('parseReplayPart відхиляє %j', (p) => {
    expect(parseReplayPart({ t: 'replayPart', ...p })).toBeNull()
  })
})

describe('ChunkAssembler', () => {
  const part = (i: number, n: number, b: Buffer) => ({ i, n, data: b.toString('base64') })

  it('збирає шматки в будь-якому порядку й ігнорує повтори', () => {
    const a = new ChunkAssembler('bad')
    expect(a.add(part(2, 3, Buffer.from('cc')))).toBeNull()
    expect(a.add(part(0, 3, Buffer.from('aa')))).toBeNull()
    expect(a.add(part(0, 3, Buffer.from('aa')))).toBeNull()
    expect(a.add(part(1, 3, Buffer.from('bb')))?.toString()).toBe('aabbcc')
  })

  it('кидає помилку, якщо n змінилось або розмір завеликий', () => {
    const a = new ChunkAssembler('bad')
    a.add(part(0, 2, Buffer.from('a')))
    expect(() => a.add(part(1, 3, Buffer.from('b')))).toThrow('bad')
    const big = new ChunkAssembler('bad', 4)
    big.add(part(0, 2, Buffer.from('abc')))
    expect(() => big.add(part(1, 2, Buffer.from('de')))).toThrow('bad')
  })

  it('decodeReplay відхиляє пошкоджений gzip, не JSON і неправильні кадри', () => {
    expect(() => decodeReplay(Buffer.from('не gzip'))).toThrow(CORRUPT_REPLAY)
    expect(() => decodeReplay(gzipSync('{не json'))).toThrow(CORRUPT_REPLAY)
    expect(() => decodeReplay(gzipSync(JSON.stringify([{ turn: 'x' }])))).toThrow(CORRUPT_REPLAY)
    expect(decodeReplay(gzipSync('[]'))).toEqual([])
  })
})
