import { mkdtempSync, readdirSync, rmSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { gzipSync } from 'node:zlib'
import { afterEach, describe, expect, it } from 'vitest'
import europeDef from '../../maps/europe/map.json'
import { buildMap, type MapDef } from '../core'
import { MAX_FRAME } from '../relay/core'
import type { NetMap } from '../shared/api'
import { canonicalJson } from '../shared/customMap'
import { MAPS } from '../shared/maps'
import { MAX_MAP_PARTS, PROTOCOL_VERSION, type HostMsg, type PlayerView } from '../shared/protocol'
import { GameHost, type Conn } from './host'
import { customMapId } from './mapHash'
import { fileLibrary } from './mapLibrary'
import { bundleFor, CORRUPT_MAP, decodeMap, fileMapCache, MapAssembler } from './mapSync'
import { NetSession, memoryStore, parseSavedGame } from './session'

const dirs: string[] = []
const tmp = (): string => {
  const d = mkdtempSync(join(tmpdir(), 'dyp-sync-'))
  dirs.push(d)
  return d
}
afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true })
})

const def = europeDef as unknown as MapDef
const view = MAPS['europe']!.view
const id = customMapId({ map: def, view })
const bundle = bundleFor(id, def, view)

class FakeConn implements Conn {
  msgs: HostMsg[] = []
  send(m: HostMsg): void {
    this.msgs.push(m)
  }
  parts = () => this.msgs.filter((m): m is Extract<HostMsg, { t: 'mapPart' }> => m.t === 'mapPart')
}

const customHost = (now: () => number = () => 0) => new GameHost({ map: buildMap(def), mapId: id, view, mapBundle: bundle, customMap: { title: 'Моя', map: def, view }, password: 'pw', now })
const joined = (host: GameHost, maps = true, v = PROTOCOL_VERSION) => {
  const c = new FakeConn()
  host.handle(c, { t: 'join', v, name: 'Гість', password: 'pw', ...(maps ? { maps: true as const } : {}) })
  return c
}
const partsOf = (c: FakeConn) => c.parts().map((p) => ({ t: 'mapPart', id: p.id, i: p.i, n: p.n, data: p.data }))

describe('хост віддає власну карту', () => {
  it('відповідає шматками, з яких збирається та сама карта', () => {
    const host = customHost()
    const g = joined(host)
    host.handle(g, { t: 'getMap' })
    const parts = g.parts()
    expect(parts.length).toBeGreaterThan(1)
    expect(parts.length).toBeLessThanOrEqual(MAX_MAP_PARTS)
    expect(new Set(parts.map((p) => p.n))).toEqual(new Set([parts.length]))
    const asm = new MapAssembler(id)
    let got = null
    for (const p of parts) got = asm.add(p)
    expect(got?.map.id).toBe(def.id)
  })

  it('не частіше раз на 10 секунд для одного з’єднання', () => {
    let now = 1000
    const host = customHost(() => now)
    const g = joined(host)
    host.handle(g, { t: 'getMap' })
    const first = g.parts().length
    now += 5000
    host.handle(g, { t: 'getMap' })
    expect(g.parts().length).toBe(first)
    expect(g.msgs.at(-1)).toMatchObject({ t: 'error' })
    now += 6000
    host.handle(g, { t: 'getMap' })
    expect(g.parts().length).toBe(first * 2)
  })

  it('на вбудованій карті мовчить, а без входу в гру відмовляє', () => {
    const host = new GameHost({ map: MAPS['demo']!.map, mapId: 'demo', password: 'pw' })
    const g = joined(host)
    host.handle(g, { t: 'getMap' })
    expect(g.parts()).toHaveLength(0)
    const custom = customHost()
    const stranger = new FakeConn()
    custom.handle(stranger, { t: 'getMap' })
    expect(stranger.parts()).toHaveLength(0)
    expect(stranger.msgs[0]).toMatchObject({ t: 'error', code: 'not_joined' })
  })

  it('старий клієнт на власній карті отримує зрозумілу помилку, на вбудованій грає', () => {
    const old = joined(customHost(), false)
    expect(old.msgs[0]).toMatchObject({ t: 'error', code: 'bad_version' })
    const builtin = new GameHost({ map: MAPS['demo']!.map, mapId: 'demo', password: 'pw' })
    expect(joined(builtin, false).msgs[0]).toMatchObject({ t: 'welcome' })
    expect(joined(builtin, true).msgs[0]).toMatchObject({ t: 'welcome' })
    expect(joined(builtin, true, 3).msgs[0]).toMatchObject({ t: 'error', code: 'bad_version' })
  })

  it('шматок Європи в обгортці реле менший за MAX_FRAME', () => {
    const host = customHost()
    const g = joined(host)
    host.handle(g, { t: 'getMap' })
    for (const p of g.parts()) {
      const frame = JSON.stringify({ c: 'g1', m: JSON.stringify(p) })
      expect(frame.length).toBeLessThan(MAX_FRAME)
    }
  })
})

describe('гравець збирає карту', () => {
  const parts = (): ReturnType<typeof partsOf> => {
    const host = customHost()
    const g = joined(host)
    host.handle(g, { t: 'getMap' })
    return partsOf(g)
  }

  it('з перемішаних шматків, з дублями', () => {
    const ps = parts().reverse()
    const asm = new MapAssembler(id)
    expect(asm.add(ps[0])).toBeNull()
    expect(asm.add(ps[0])).toBeNull()
    expect(asm.add(ps[1])?.map.id).toBe(def.id)
  })

  it('шматок чужої карти ігнорується, межі порушені дають помилку', () => {
    const [p] = parts()
    const asm = new MapAssembler(id)
    expect(asm.add({ ...p, id: 'c-0000000000000000' })).toBeNull()
    expect(asm.add({ ...p, i: 99 })).toBeNull()
    expect(asm.add({ ...p, n: 65 })).toBeNull()
    expect(asm.add(p)).toBeNull()
    expect(() => asm.add({ ...p, i: 1, n: p!.n + 1 })).toThrow(CORRUPT_MAP)
  })

  it('неправильний хеш: інша карта під чужим id', () => {
    const other = { ...def, id: 'tampered' }
    expect(() => decodeMap(id, bundleFor(id, other, view).gz)).toThrow(CORRUPT_MAP)
  })

  it('завеликий після розпаковки gzip відкидається', () => {
    const bomb = gzipSync(Buffer.alloc(6 * 1024 * 1024, 32))
    expect(bomb.length).toBeLessThan(100_000)
    expect(() => decodeMap(id, bomb)).toThrow(CORRUPT_MAP)
    expect(() => decodeMap(id, Buffer.from('не gzip'))).toThrow(CORRUPT_MAP)
  })

  it('стиснута карта понад 2 МБ відкидається за сумою шматків', () => {
    const asm = new MapAssembler(id)
    const data = 'A'.repeat(43_692) // найбільший дозволений шматок: 32 769 байтів
    expect(() => {
      for (let i = 0; i < 64; i++) asm.add({ t: 'mapPart', id, i, n: 64, data })
    }).toThrow(CORRUPT_MAP)
  })
})

describe('кеш отриманих карт', () => {
  const b = { map: def, view }

  it('читає записане й тримає до ліміту найновіших', () => {
    const dir = tmp()
    const cache = fileMapCache(dir, 2)
    cache.put(id, b)
    expect(cache.get(id)?.map.id).toBe(def.id)
    // старі файли з чужими id: найстаріший вилучається
    for (const [n, age] of [['c-aaaaaaaaaaaaaaaa', 300], ['c-bbbbbbbbbbbbbbbb', 200]] as const) {
      writeFileSync(join(dir, `${n}.json`), '{}')
      utimesSync(join(dir, `${n}.json`), Date.now() / 1000 - age, Date.now() / 1000 - age)
    }
    cache.put(id, b)
    expect(readdirSync(dir).sort()).toEqual([`${id}.json`, 'c-bbbbbbbbbbbbbbbb.json'].sort())
  })

  it('id зі слешами й підмінений вміст не читаються', () => {
    const dir = tmp()
    const cache = fileMapCache(dir)
    expect(cache.get('../x')).toBeNull()
    cache.put('../x', b)
    expect(readdirSync(dir)).toEqual([])
    writeFileSync(join(dir, `${id}.json`), canonicalJson({ map: { ...def, id: 'other' }, view }))
    expect(cache.get(id)).toBeNull()
  })
})

describe('збереження з власною картою', () => {
  const save = (customMap: unknown, mapId = id): unknown => {
    const host = customHost()
    return { id: 'slot-one', host: { ...host.snapshot(), mapId, customMap }, name: 'Хост', savedAt: 1 }
  }
  const custom = { title: 'Моя', map: def, view }

  it('приймається, а snapshot містить карту', () => {
    expect(customHost().snapshot().customMap?.title).toBe('Моя')
    const g = parseSavedGame(save(custom))
    expect(g?.host.customMap?.title).toBe('Моя')
  })

  it('підмінена карта чи id, відсутня карта й карта у вбудованого id відхиляються', () => {
    expect(parseSavedGame(save({ ...custom, map: { ...def, id: 'tampered' } }))).toBeNull()
    expect(parseSavedGame(save(custom, 'c-0000000000000000'))).toBeNull()
    expect(parseSavedGame(save(undefined))).toBeNull()
    expect(parseSavedGame(save({ ...custom, title: 'x'.repeat(61) }))).toBeNull()
    expect(parseSavedGame(save(custom, 'demo'))).toBeNull()
    expect(parseSavedGame(save(custom, 'nope'))).toBeNull()
  })
})

const until = async (cond: () => boolean, ms = 4000) => {
  const t = Date.now()
  while (!cond()) {
    if (Date.now() - t > ms) throw new Error('час очікування вичерпано')
    await new Promise((r) => setTimeout(r, 10))
  }
}

describe('власна карта між двома сесіями', () => {
  const sessions: NetSession[] = []
  afterEach(async () => {
    for (const s of sessions.splice(0)) await s.leave()
  })
  const make = (maps: ConstructorParameters<typeof NetSession>[5], store = memoryStore()) => {
    const out = { maps: [] as NetMap[], errors: [] as string[], view: null as PlayerView | null }
    const s = new NetSession(
      (ch, p) => {
        if (ch === 'net:map') out.maps.push(p as NetMap)
        else if (ch === 'net:error') out.errors.push(String(p))
        else if (ch === 'net:view') out.view = p as PlayerView | null
      },
      undefined,
      async () => ({ ok: true, publicIp: '127.0.0.1' }),
      async () => undefined,
      store,
      maps
    )
    sessions.push(s)
    return { s, out }
  }

  it('гравець без карти отримує її від хоста, кешує, у бібліотеку не додає; збереження самодостатнє', async () => {
    const hostLib = fileLibrary(tmp())
    const added = hostLib.add(JSON.stringify({ map: def, view }), 'Моя карта')
    if (!added.ok || !added.id) throw new Error('карту не додано')
    const store = memoryStore()
    const host = make({ library: hostLib }, store)
    const r = await host.s.hostGame({ name: 'Хост', password: 'pw', port: 0, mapId: added.id })
    if (!r.ok) throw new Error(r.error)
    await until(() => host.out.maps.length > 0)
    expect(host.out.maps[0]).toMatchObject({ id: added.id, title: 'Моя карта' })

    const guestLib = fileLibrary(tmp())
    const cacheDir = tmp()
    const guest = make({ library: guestLib, cache: fileMapCache(cacheDir) })
    expect((await guest.s.join({ invite: r.invite, name: 'Гість' })).ok).toBe(true)
    await until(() => guest.out.maps.length > 0)
    expect(guest.out.maps[0]).toMatchObject({ id: added.id, title: def.id })
    expect(readdirSync(cacheDir)).toEqual([`${added.id}.json`])
    expect(guestLib.list()).toEqual([])

    // Гість із кешем не питає хоста вдруге
    await guest.s.leave()
    const again = make({ cache: fileMapCache(cacheDir) })
    await again.s.join({ invite: r.invite, name: 'Гість' })
    await until(() => again.out.maps.length > 0)

    // Збереження містить карту, і хост продовжує партію без бібліотеки
    host.s.start()
    const [saved] = store.listGames()
    expect(saved?.host.customMap?.map.id).toBe(def.id)
    await host.s.leave()
    const resumed = make({}, store)
    const back = await resumed.s.resumeGame({ name: 'Хост', id: saved!.id })
    expect(back.ok).toBe(true)
    await until(() => resumed.out.maps.length > 0)
    expect(resumed.s.savedGames()[0]?.customMap?.title).toBe('Моя карта')
  })

  it('хост не знає карти: помилка, гра не створюється', async () => {
    const host = make({ library: fileLibrary(tmp()) })
    const r = await host.s.hostGame({ name: 'Хост', port: 0, mapId: 'c-0123456789abcdef' })
    expect(r.ok).toBe(false)
  })
})

describe('підроблена карта від хоста не відкривається', () => {
  it('сесія показує помилку й виходить з гри', async () => {
    const lib = fileLibrary(tmp())
    const added = lib.add(JSON.stringify({ map: def, view }))
    if (!added.ok || !added.id) throw new Error('карту не додано')
    const errors: string[] = []
    let last: PlayerView | null | undefined
    const host = new NetSession(() => undefined, undefined, async () => ({ ok: true }), async () => undefined, memoryStore(), { library: lib })
    const r = await host.hostGame({ name: 'Хост', port: 0, mapId: added.id })
    if (!r.ok) throw new Error(r.error)
    // Хост-підробка: інша карта під тим самим id. Замінюємо дані, які він віддає
    const real = (host as unknown as { host: { opts: { mapBundle: unknown } } }).host
    real.opts.mapBundle = { id: added.id, gz: bundleFor(added.id, { ...def, id: 'fake' }, view).gz }
    const guest = new NetSession((ch, p) => {
      if (ch === 'net:error') errors.push(String(p))
      if (ch === 'net:view') last = p as PlayerView | null
    })
    await guest.join({ invite: r.invite, name: 'Гість' })
    await until(() => errors.includes(CORRUPT_MAP))
    await until(() => last === null)
    await guest.leave()
    await host.leave()
  })
})

