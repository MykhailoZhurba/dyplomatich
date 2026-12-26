import { afterEach, describe, expect, it, vi } from 'vitest'
import type { PlayerView } from '../shared/protocol'
import { decodeInvite } from '../shared/protocol'
import { NetSession, memoryStore, parseSavedGame, isSaveId, pickLanIp, fetchPublicIp, type SavedGame, type SessionStore } from './session'

const until = async (cond: () => boolean, ms = 3000) => {
  const t = Date.now()
  while (!cond()) {
    if (Date.now() - t > ms) throw new Error('час очікування вичерпано')
    await new Promise((r) => setTimeout(r, 10))
  }
}

describe('статистика завершеної партії', () => {
  it('запис іде в обробник один раз на результат, з id слота', async () => {
    const got: { id: string; winners: string[] }[] = []
    const s = new NetSession(() => undefined, undefined, async () => ({ ok: true, publicIp: '127.0.0.1' }), async () => undefined, memoryStore(), {}, (r) => got.push(r))
    await s.hostGame({ name: 'Хост', password: 'pw', port: 0, mapId: 'demo' })
    s.claim('P')
    s.start()
    const internal = s as unknown as { persist(h: unknown): void; host: { state: object; setState(s: object): void } }
    internal.persist(internal.host)
    expect(got).toHaveLength(0)
    internal.host.setState({ ...internal.host.state, winners: ['P'] })
    internal.persist(internal.host)
    internal.persist(internal.host)
    expect(got).toHaveLength(1)
    expect(got[0]!.winners).toEqual(['P'])
    expect(got[0]!.id).toMatch(/^[A-Za-z0-9_-]{6,40}$/)
    await s.leave()
  })
})

describe('автозбереження з обмеженням частоти', () => {
  afterEach(() => vi.useRealTimers())
  const setup = async () => {
    const store = memoryStore()
    let saves = 0
    const counting: SessionStore = { ...store, saveGame: (g) => (saves++, store.saveGame(g)) }
    const s = new NetSession(() => undefined, undefined, async () => ({ ok: true, publicIp: '127.0.0.1' }), async () => undefined, counting)
    await s.hostGame({ name: 'Хост', password: 'pw', port: 0, mapId: 'demo' })
    s.claim('P')
    s.start()
    await until(() => saves > 0)
    const internal = s as unknown as { persist(h: unknown): void; host: { state: { turn: number }; started: boolean } }
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] })
    return { s, internal, saves: () => saves, base: () => (saves = 0) }
  }

  it('20 змін за секунду дають один запис', async () => {
    const { s, internal, saves, base } = await setup()
    await vi.advanceTimersByTimeAsync(1100)
    base()
    for (let i = 0; i < 20; i++) internal.persist(internal.host)
    expect(saves()).toBe(1)
    await vi.advanceTimersByTimeAsync(1100)
    expect(saves()).toBe(2) // відкладений хвіст дописано таймером
    await s.leave()
  })

  it('leave() дописує відкладене збереження', async () => {
    const { s, internal, saves, base } = await setup()
    await vi.advanceTimersByTimeAsync(1100)
    base()
    internal.persist(internal.host)
    internal.persist(internal.host)
    expect(saves()).toBe(1)
    await s.leave()
    expect(saves()).toBe(2)
  })

  it('зміна фази пишеться одразу', async () => {
    const { s, internal, saves, base } = await setup()
    await vi.advanceTimersByTimeAsync(1100)
    base()
    internal.persist(internal.host)
    const h = internal.host as unknown as { state: Record<string, unknown> }
    h.state = { ...h.state, turn: (h.state['turn'] as number) + 1 }
    internal.persist(internal.host)
    expect(saves()).toBe(2)
    await s.leave()
  })

  it('правка адміна пишеться одразу', async () => {
    const { s, internal, saves, base } = await setup()
    await vi.advanceTimersByTimeAsync(1100)
    base()
    internal.persist(internal.host)
    expect(saves()).toBe(1)
    s.rollback(1, 'move')
    expect(saves()).toBe(2)
    await s.leave()
  })
})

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

  it('глядач приєднується з прапорцем, а голоси за нічию йдуть через сесію', async () => {
    const host = make()
    const r = await host.s.hostGame({ name: 'Хост', password: 'pw', port: 0, mapId: 'demo' })
    if (!r.ok) throw new Error(r.error)
    const guest = make()
    const watcher = make()
    expect((await guest.s.join({ invite: r.invite, name: 'Гість' })).ok).toBe(true)
    expect((await watcher.s.join({ invite: r.invite, name: 'Глядач', spectate: true })).ok).toBe(true)
    host.s.claim('P')
    guest.s.claim('Q')
    await until(() => guest.view()?.players.filter((p) => p.power).length === 2)
    host.s.start()
    await until(() => watcher.view()?.started === true)
    expect(watcher.view()?.spectator).toBe(true)
    expect(host.view()?.players.filter((p) => p.spectator)).toHaveLength(1)
    host.s.draw(true)
    await until(() => guest.view()?.state.drawVotes?.includes('P') === true)
    guest.s.draw(true)
    await until(() => host.view()?.state.drawn === true)
    await until(() => watcher.view()?.state.drawn === true)
  })

  it('старт з налаштуваннями партії: некоректні відхиляються з помилкою, коректні потрапляють у стан', async () => {
    const host = make()
    expect((await host.s.hostGame({ name: 'Хост', password: 'pw', port: 0, mapId: 'demo' })).ok).toBe(true)
    host.s.claim('P')
    await until(() => host.view()?.yourPower === 'P')
    host.s.start({ victoryMode: 'majority', options: { turnLimit: 5 } })
    expect(host.errors.at(-1)).toContain('парним')
    expect(host.view()?.started).toBe(false)
    host.s.start({ victoryMode: 'last', options: { turnLimit: 10 } })
    await until(() => host.view()?.started === true)
    expect(host.view()?.state.options).toEqual({ turnLimit: 10 })
    expect(host.view()?.state.victoryMode).toBe('last')
  })

  it('розпочата гра зберігається, і хост продовжує її з тим самим кодом, а гравці повертаються до своїх держав', async () => {
    const hostStore = memoryStore()
    const guestStore = memoryStore()
    const host = make(hostStore)
    expect(host.s.savedGames()).toEqual([])
    const r = await host.s.hostGame({ name: 'Хост', password: 'pw', port: 0, mapId: 'demo' })
    if (!r.ok) throw new Error(r.error)
    const guest = make(guestStore)
    const first = await guest.s.join({ invite: r.invite, name: 'Гість' })
    host.s.claim('P')
    guest.s.claim('Q')
    await until(() => guest.view()?.players.filter((p) => p.power).length === 2)
    expect(host.s.savedGames()).toEqual([]) // лобі не зберігається
    host.s.start()
    await until(() => guest.view()?.started === true)
    await until(() => host.s.savedGames()[0]?.turn === 1)
    const id = host.s.savedGames()[0]!.id

    // Хост закрив застосунок, потім продовжив гру
    await host.s.leave()
    await guest.s.leave()
    const again = make(hostStore)
    const r2 = await again.s.resumeGame({ name: 'Хост', id })
    if (!r2.ok) throw new Error(r2.error)
    await until(() => again.view()?.yourPower === 'P')
    expect(again.view()?.started).toBe(true)
    const back = make(guestStore)
    const rejoin = await back.s.join({ invite: r2.invite, name: 'Гість' })
    expect(rejoin.ok).toBe(true)
    await until(() => back.view()?.yourPower === 'Q')
    // Ключ партії для приватних міток не змінюється після «Продовжити»
    expect(r2.gameKey).toBe(r.gameKey)
    expect(r.gameKey).toBe(`h:${id}`)
    expect(first.ok && first.gameKey).toBe(rejoin.ok && rejoin.gameKey)
  })

  /** Хост із двома гравцями-ботами не потрібен: досить розпочати гру одним хостом */
  const startedHost = async (store: SessionStore, label?: string) => {
    const host = make(store)
    const r = await host.s.hostGame({ name: 'Хост', password: 'pw', port: 0, mapId: 'demo', label })
    if (!r.ok) throw new Error(r.error)
    host.s.claim('P')
    await until(() => host.view()?.yourPower === 'P')
    host.s.start()
    await until(() => host.view()?.started === true)
    await until(() => host.s.savedGames().length > 0)
    return { host, invite: r.invite }
  }

  it('дві гри лежать у двох слотах, автозбереження пише лише поточний', async () => {
    const store = memoryStore()
    const a = await startedHost(store, '  Вечірня  ')
    const [first] = store.listGames()
    expect(first!.label).toBe('Вечірня')
    await a.host.s.leave()
    const b = await startedHost(store)
    const games = store.listGames()
    expect(games).toHaveLength(2)
    const second = games.find((g) => g.id !== first!.id)!
    expect(isSaveId(second.id)).toBe(true)
    expect(second.label).toBeUndefined()
    const before = JSON.stringify(store.loadGame(first!.id))
    b.host.s.force()
    await until(() => (store.loadGame(second.id)?.savedAt ?? 0) > second.savedAt)
    expect(JSON.stringify(store.loadGame(first!.id))).toBe(before)
    expect(b.host.s.savedGames()[0]!.seats).toEqual([{ power: 'P', player: 'Хост' }])
  })

  it('видалення прибирає слот, але не гру, що йде', async () => {
    const store = memoryStore()
    const { host } = await startedHost(store)
    const id = host.s.savedGames()[0]!.id
    expect(host.s.deleteSave(id)).toEqual({ ok: false, error: 'Ця гра зараз іде' })
    await host.s.leave()
    expect(host.s.deleteSave(id)).toEqual({ ok: true })
    expect(host.s.savedGames()).toEqual([])
    expect(host.s.deleteSave('../../etc')).toEqual({ ok: false, error: 'Збереження не знайдено' })
  })

  it('перейменування зберігається, а задовга чи заборонена назва відхиляється', async () => {
    const store = memoryStore()
    const { host } = await startedHost(store, 'Стара')
    const id = host.s.savedGames()[0]!.id
    expect(host.s.renameSave(id, ' Нова ')).toEqual({ ok: true })
    expect(host.s.savedGames()[0]!.label).toBe('Нова')
    expect(host.s.renameSave(id, 'я'.repeat(61)).ok).toBe(false)
    expect(host.s.renameSave(id, 'жид').ok).toBe(false)
    expect(host.s.savedGames()[0]!.label).toBe('Нова')
    // автозбереження зберігає нову назву
    host.s.force()
    await until(() => (store.loadGame(id)?.savedAt ?? 0) > Date.now() - 2000)
    expect(store.loadGame(id)!.label).toBe('Нова')
    expect(host.s.renameSave(id, '')).toEqual({ ok: true })
    expect(host.s.savedGames()[0]!.label).toBeUndefined()
    expect((await host.s.hostGame({ name: 'Х', label: 'я'.repeat(61), port: 0, mapId: 'demo' })).ok).toBe(false)
  })

  it('експорт і імпорт дають нову id, і гра продовжується з тим самим кодом', async () => {
    const store = memoryStore()
    const { host, invite } = await startedHost(store, 'Файл')
    const id = host.s.savedGames()[0]!.id
    const text = host.s.exportSave(id)!
    await host.s.leave()
    const other = memoryStore()
    const s2 = make(other)
    const imp = s2.s.importSave(text)
    if (!imp.ok) throw new Error(imp.error)
    expect(imp.id).not.toBe(id)
    expect(s2.s.savedGames()[0]!.label).toBe('Файл')
    const r = await s2.s.resumeGame({ name: 'Хост', id: imp.id })
    if (!r.ok) throw new Error(r.error)
    expect(r.invite).toBe(invite)
    expect(s2.s.importSave('не json')).toEqual({ ok: false, error: 'Файл не схожий на збереження Diplomatych' })
    expect(s2.s.importSave('{"host":{}}').ok).toBe(false)
    expect(s2.s.exportSave('../x')).toBeNull()
  })

  it('parseSavedGame відхиляє погану id, реле й відсутній стан', async () => {
    const { host } = await startedHost(memoryStore())
    const good = JSON.parse(host.s.exportSave(host.s.savedGames()[0]!.id)!) as SavedGame
    expect(parseSavedGame(good)?.id).toBe(good.id)
    expect(parseSavedGame({ ...good, id: '../a' })).toBeNull()
    expect(parseSavedGame({ ...good, id: 'abc' })).toBeNull()
    expect(parseSavedGame({ ...good, relay: { url: 'http://x', room: 'roomroom', key: 'k' } })).toBeNull()
    expect(parseSavedGame({ ...good, relay: { url: 'wss://a.workers.dev', room: 'bad room', key: 'k' } })).toBeNull()
    expect(parseSavedGame({ ...good, relay: { url: 'wss://a.workers.dev', room: 'roomroom1', key: 'k' } })).not.toBeNull()
    expect(parseSavedGame({ ...good, host: { ...good.host, state: undefined } })).toBeNull()
    expect(parseSavedGame({ ...good, host: { ...good.host, mapId: 'nope' } })).toBeNull()
    expect(parseSavedGame({ ...good, host: { ...good.host, v: 2 } })).toBeNull()
    expect(parseSavedGame({ ...good, port: 1.5 })).toBeNull()
    expect(parseSavedGame({ ...good, host: { ...good.host, players: [{ token: 1 }] } })).toBeNull()
    expect(parseSavedGame({ ...good, label: 'жид' })?.label).toBeUndefined()
    expect(parseSavedGame(null)).toBeNull()
  })

  it('зіпсоване збереження відхиляється й не ховає решту партій зі списку', async () => {
    const { host } = await startedHost(memoryStore())
    const good = JSON.parse(host.s.exportSave(host.s.savedGames()[0]!.id)!) as SavedGame
    const broken = (patch: object) => ({ ...good, host: { ...good.host, ...patch } })
    for (const patch of [
      { state: {} }, { state: { ...good.host.state, units: null } }, { state: { ...good.host.state, phase: 'zzz' } }, { bots: undefined }, { bots: 'x' }, { bots: [['P', 'geniy']] },
      { frames: null }, { frames: [{}] }, { log: null }, { log: [1] }, { chatLog: null }, { chatLog: [{}] }, { players: [{ id: 'a', name: 'b', token: 'c', power: 5 }] }
    ]) {
      expect(parseSavedGame(broken(patch)), JSON.stringify(patch).slice(0, 60)).toBeNull()
      expect(host.s.importSave(JSON.stringify(broken(patch))).ok).toBe(false)
    }
    expect(host.s.savedGames().length).toBe(1)
    // зіпсовані точки відкату просто зникають, гра від цього не псується
    expect(parseSavedGame(broken({ checkpoints: [good.host.state, {}] }))?.host.checkpoints).toEqual([good.host.state])
    expect(parseSavedGame(broken({ checkpoints: 'x' }))?.host.checkpoints).toEqual([])
  })

  it('партія, стан якої не відповідає її карті, не відкривається, а пояснює чому', async () => {
    const { host } = await startedHost(memoryStore())
    const good = JSON.parse(host.s.exportSave(host.s.savedGames()[0]!.id)!) as SavedGame
    const units = [{ id: 'u1', type: 'army' as const, owner: 'P', at: 'nowhere' }]
    const imp = host.s.importSave(JSON.stringify({ ...good, host: { ...good.host, state: { ...good.host.state, units } } }))
    if (!imp.ok) throw new Error(imp.error)
    expect(await host.s.resumeGame({ name: 'Хост', id: imp.id })).toEqual({ ok: false, error: 'Збереження пошкоджено' })
  })

  it('parseSavedGame лишає правильний дедлайн і відкидає зіпсований, не ламаючи гру', async () => {
    const { host } = await startedHost(memoryStore())
    const good = JSON.parse(host.s.exportSave(host.s.savedGames()[0]!.id)!) as SavedGame
    const withDl = (deadline: unknown) => parseSavedGame({ ...good, host: { ...good.host, deadline } })
    expect(withDl({ at: 5, auto: true, repeatMs: 9 })?.host.deadline).toEqual({ at: 5, auto: true, repeatMs: 9 })
    expect(withDl({ at: 5, auto: false })?.host.deadline).toEqual({ at: 5, auto: false })
    for (const bad of [{ at: 'x', auto: true }, { at: 5 }, { at: 5, auto: true, repeatMs: -1 }, 'x', { at: Infinity, auto: true }]) {
      const g = withDl(bad)
      expect(g).not.toBeNull()
      expect(g?.host.deadline).toBeUndefined()
    }
  })

  it('некоректний код запрошення дає зрозумілу помилку', async () => {
    const g = make()
    const j = await g.s.join({ invite: 'абракадабра', name: 'Х' })
    expect(j).toEqual({ ok: false, error: expect.stringContaining('DYP1-') })
  })

  it('знімок для звіту є лише в хоста', async () => {
    const host = make()
    expect(host.s.debugSnapshot()).toBeNull()
    const r = await host.s.hostGame({ name: 'Хост', password: 'pw', port: 0, mapId: 'demo' })
    if (!r.ok) throw new Error(r.error)
    expect(host.s.debugSnapshot()?.mapId).toBe('demo')
    const guest = make()
    await guest.s.join({ invite: r.invite, name: 'Гість' })
    expect(guest.s.debugSnapshot()).toBeNull()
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

  it('дедлайн ставить лише хост, гравці бачать його, а збереження його тримає', async () => {
    const store = memoryStore()
    const host = make(store)
    expect(host.s.setDeadline(Date.now() + 3600_000, false, false).ok).toBe(false)
    const r = await host.s.hostGame({ name: 'Хост', password: 'pw', port: 0, mapId: 'demo' })
    if (!r.ok) throw new Error(r.error)
    host.s.claim('P')
    host.s.start()
    await until(() => host.view()?.started === true)
    const at = Date.now() + 3600_000
    expect(host.s.setDeadline(at, false, true)).toEqual({ ok: true })
    await until(() => host.view()?.deadline?.at === at)
    expect(host.s.setDeadline(Date.now() - 1000, false, false)).toEqual({ ok: false, error: 'Дедлайн має бути в майбутньому' })
    const guest = make()
    expect((await guest.s.join({ invite: r.invite, name: 'Гість' })).ok).toBe(true)
    await until(() => guest.view()?.deadline?.at === at)
    expect(guest.s.setDeadline(null, false, false).ok).toBe(false)
    await host.s.leave()
    expect(store.listGames()[0]?.host.deadline).toEqual({ at, auto: false, repeatMs: expect.any(Number) })
    await guest.s.leave()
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

describe('гра з ведучим', () => {
  const session = (store: SessionStore, views: PlayerView[], papers: unknown[]) =>
    new NetSession((ch, v) => {
      if (ch === 'net:view' && v) views.push(v as PlayerView)
      if (ch === 'net:papers') papers.push(v)
    }, undefined, async () => ({ ok: true, publicIp: '127.0.0.1' }), async () => undefined, store)

  it('хост стає ведучим, і після «Продовжити» ним лишається', async () => {
    const store = memoryStore()
    const views: PlayerView[] = []
    const papers: unknown[] = []
    const s = session(store, views, papers)
    const mine = () => views.at(-1)?.players.find((p) => p.id === views.at(-1)?.you)
    await s.hostGame({ name: 'Ведучий', password: 'pw', port: 0, mapId: 'demo', led: true })
    await until(() => mine()?.leader === true)
    expect(views.at(-1)?.led).toBe(true)
    await until(() => papers.length > 0)
    expect(papers[0]).toEqual({ papers: [], reset: true })
    s.start()
    expect(s.setDecay(3).ok).toBe(true)
    expect(s.setStability('P', 70, 'тест').ok).toBe(true)
    expect(s.reviewPaper('P', null)).toEqual({ ok: false, error: 'Газети немає' })
    // «Порахувати» для фази, що вже минула, нічого не робить
    s.force({ turn: 1, phase: 'form' })
    expect(s.adminInfo()?.rollback).toHaveLength(1)
    s.force({ turn: 1, phase: 'move' })
    expect(s.adminInfo()?.rollback.length).toBeGreaterThan(1)
    await s.leave()
    const [saved] = s.savedGames()
    expect(saved?.led).toBe(true)

    views.length = 0
    await s.resumeGame({ name: 'Ведучий', id: saved!.id })
    await until(() => mine()?.leader === true)
    expect(views.at(-1)?.players).toHaveLength(1)
    expect(views.at(-1)?.press?.decay).toBe(3)
    await s.leave()
  })

  it('звичайна гра без ведучого, а led у збереженні лише рівно true', async () => {
    const store = memoryStore()
    const s = session(store, [], [])
    await s.hostGame({ name: 'Хост', password: 'pw', port: 0, mapId: 'demo' })
    s.claim('P')
    s.start()
    await until(() => store.listGames().length > 0)
    await s.leave()
    const g = store.listGames()[0]!
    expect(g.host.led).toBeUndefined()
    expect(s.savedGames()[0]?.led).toBeUndefined()
    expect(parseSavedGame({ ...g, host: { ...g.host, led: 'true' } })?.host).not.toHaveProperty('led')
    expect(parseSavedGame({ ...g, host: { ...g.host, led: true } })?.host.led).toBe(true)
  })
})
