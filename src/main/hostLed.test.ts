import { describe, expect, it } from 'vitest'
import { testMap } from '../core/testkit'
import { PROTOCOL_VERSION, type ChatMessage, type HostMsg, type PlayerView } from '../shared/protocol'
import type { Paper } from '../shared/press'
import type { Role } from '../shared/roles'
import { GameHost, type Conn } from './host'

class FakeConn implements Conn {
  msgs: HostMsg[] = []
  token = ''
  send(m: HostMsg): void {
    if (m.t === 'welcome') this.token = m.token
    this.msgs.push(structuredClone(m))
  }
  get view(): PlayerView {
    return [...this.msgs].reverse().find((m): m is Extract<HostMsg, { t: 'view' }> => m.t === 'view')!.view
  }
  get errors(): string[] {
    return this.msgs.flatMap((m) => (m.t === 'error' ? [m.message] : []))
  }
  get chat(): ChatMessage[] {
    return this.msgs.flatMap((m) => (m.t === 'chat' ? m.messages : []))
  }
  get paperMsgs() {
    return this.msgs.flatMap((m) => (m.t === 'papers' ? [m] : []))
  }
  /** Газети так, як їх складає клієнт */
  get papers(): Paper[] {
    return this.paperMsgs.reduce<Paper[]>((all, m) => (m.reset ? m.papers : [...all, ...m.papers]), [])
  }
}

const join = (host: GameHost, name: string, power?: string, role?: Role, extra: { spectate?: true; token?: string } = {}) => {
  const c = new FakeConn()
  host.handle(c, { t: 'join', v: PROTOCOL_VERSION, name, password: 'pw', led: true, ...extra })
  if (power) host.handle(c, { t: 'claim', power, ...(role ? { role } : {}) })
  return c
}

const setup = () => {
  const host = new GameHost({ map: testMap, password: 'pw', led: true, rng: () => 0 })
  const leader = join(host, 'Ведучий')
  host.lead(leader.token)
  const head = join(host, 'Петро', 'P')
  const culture = join(host, 'Кіра', 'P', 'culture')
  const marshal = join(host, 'Марко', 'P', 'marshal')
  const q = join(host, 'Кім', 'Q')
  const watcher = join(host, 'Глядач', undefined, undefined, { spectate: true })
  return { host, leader, head, culture, marshal, q, watcher }
}

const paper = (c: FakeConn, host: GameHost, title = 'Новини', text = 'Ми сильні') => host.handle(c, { t: 'paper', title, text })

describe('гра з ведучим', () => {
  it('ведучий без держави, не глядач, і це бачать усі', () => {
    const { host, leader, head } = setup()
    const me = head.view.players.find((p) => p.name === 'Ведучий')
    expect(me).toMatchObject({ leader: true, power: null })
    expect(me?.spectator).toBeUndefined()
    expect(leader.view.led).toBe(true)
    host.handle(leader, { t: 'claim', power: 'R' })
    expect(leader.errors).toEqual(['Ведучий не має держави'])
    expect(() => host.setSeat(leader.view.you, 'R')).toThrow('Ведучий не має держави')
    expect(() => host.setSeat(leader.view.you, null)).toThrow('Ведучий не має держави')
  })

  it('призначення забирає державу й знімає попереднього ведучого', () => {
    const { host, leader, head } = setup()
    host.lead(head.token)
    expect(head.view.players.filter((p) => p.leader).map((p) => p.name)).toEqual(['Петро'])
    expect(head.view.yourPower).toBeNull()
    expect(leader.view.players.find((p) => p.id === leader.view.you)?.leader).toBeUndefined()
  })

  it('поза грою з ведучим lead нічого не робить, а прапорець led у join ігнорується', () => {
    const host = new GameHost({ map: testMap, password: 'pw' })
    const c = join(host, 'Петро', 'P')
    host.lead(c.token)
    expect(c.view.yourPower).toBe('P')
    expect(c.view.led).toBeUndefined()
    expect(c.view.press).toBeUndefined()
    expect(c.paperMsgs).toEqual([])
    host.start()
    paper(c, host)
    host.handle(c, { t: 'chat', to: 'host', text: 'Привіт' })
    expect(c.errors).toEqual(['Газети є лише в грі з ведучим', 'Такого отримувача немає'])
    expect(() => host.setDecay(1)).toThrow('Газети є лише в грі з ведучим')
  })

  it('старий клієнт без прапорця led не заходить', () => {
    const { host } = setup()
    const c = new FakeConn()
    host.handle(c, { t: 'join', v: PROTOCOL_VERSION, name: 'Старий', password: 'pw' })
    expect(c.errors).toEqual(['Гра з ведучим: оновіть застосунок'])
    expect(c.msgs.some((m) => m.t === 'welcome')).toBe(false)
  })

  it('фази не рахуються самі, крім ПОФАРБУВАННЯ', () => {
    const { host, head, q } = setup()
    host.start()
    host.handle(head, { t: 'orders', orders: [] })
    host.handle(q, { t: 'orders', orders: [] })
    expect(host.state).toMatchObject({ turn: 1, phase: 'move' })
    host.forceResolve()
    expect(host.state).toMatchObject({ turn: 2, phase: 'move' })
    host.forceResolve()
    // ФОРМ чекає на ведучого, хоч нікому нічого робити
    expect(host.state).toMatchObject({ turn: 2, phase: 'form' })
    host.forceResolve()
    expect(host.state).toMatchObject({ turn: 3, phase: 'move' })
  })

  it('боти здають накази, але хід чекає на ведучого', () => {
    const { host } = setup()
    host.setBot('R')
    host.start()
    expect(host.viewFor({ id: 'z', name: 'z', token: 'z', power: null, conn: null }).submitted).toEqual(['R'])
    expect(host.state.turn).toBe(1)
  })

  it('дедлайн з автоматичним розрахунком рахує хід', () => {
    let fire = () => {}
    const host = new GameHost({ map: testMap, password: 'pw', led: true, now: () => 0, timers: { set: (f) => ((fire = f), 1), clear: () => {} } })
    join(host, 'Петро', 'P')
    host.start()
    host.setDeadline(60_000, true)
    const clock = host as unknown as { opts: { now: () => number } }
    clock.opts.now = () => 60_000
    fire()
    expect(host.state.turn).toBe(2)
  })

  it('ведучий бачить увесь стан: туман, таємні союзи й договори', () => {
    const { host, leader, head, q } = setup()
    host.start({ victoryMode: 'majority', options: { fog: true } })
    host.handle(head, { t: 'ally', action: 'propose', other: 'R' })
    host.handle(q, { t: 'treaty', action: 'propose', other: 'R', clauses: [{ t: 'nonAggression', until: 3 }] })
    expect(leader.view.state).toEqual(JSON.parse(JSON.stringify(host.state)))
    expect(leader.view.state.units).toHaveLength(3)
    expect(leader.view.state.treaties).toHaveLength(1)
    expect(head.view.state.treaties ?? []).toEqual([])
    expect(q.view.state.proposals).toEqual([])
  })
})

describe('чат із ведучим', () => {
  it('держава пише ведучому, а бачать це лише вона й ведучий', () => {
    const { host, leader, head, culture, q, watcher } = setup()
    host.handle(head, { t: 'chat', to: 'host', text: 'Питання' })
    host.handle(leader, { t: 'chat', to: 'P', text: 'Відповідь' })
    for (const c of [head, culture, leader]) expect(c.chat.map((m) => m.text)).toEqual(['Питання', 'Відповідь'])
    expect(leader.chat[1]).toMatchObject({ from: 'host', to: 'P', leader: true })
    expect(leader.chat[0]?.leader).toBeUndefined()
    expect(q.chat).toEqual([])
    expect(watcher.chat).toEqual([])
    expect(host.adminChats().map((m) => m.text)).toEqual(['Питання', 'Відповідь'])
  })

  it('загальний чат спільний, а приватних розмов держав ведучий не отримує', () => {
    const { host, leader, head, q } = setup()
    host.handle(head, { t: 'chat', to: 'Q', text: 'Таємно' })
    host.handle(head, { t: 'chat', to: 'P', text: 'Рада' })
    host.handle(leader, { t: 'chat', to: 'all', text: 'Увага' })
    expect(leader.chat.map((m) => m.text)).toEqual(['Увага'])
    expect(q.chat.map((m) => m.text)).toEqual(['Таємно', 'Увага'])
    host.handle(leader, { t: 'chat', to: 'host', text: 'Собі' })
    expect(leader.errors).toEqual(['Такого отримувача немає'])
  })

  it('службові повідомлення хоста ведучому не йдуть, а історія при вході фільтрується так само', () => {
    const { host, leader, head } = setup()
    const deliver = (host as unknown as { deliver(m: ChatMessage): void }).deliver.bind(host)
    deliver({ id: 100, from: 'host', to: 'P', at: 0, text: 'порушення' })
    host.handle(head, { t: 'chat', to: 'host', text: 'Питання' })
    host.handle(leader, { t: 'chat', to: 'Q', text: 'Для Q' })
    expect(leader.chat.map((m) => m.text)).toEqual(['Питання', 'Для Q'])
    const again = join(host, 'Ведучий', undefined, undefined, { token: leader.token })
    expect(again.chat.map((m) => m.text)).toEqual(['Питання', 'Для Q'])
    expect(join(host, 'Петро', undefined, undefined, { token: head.token }).chat.map((m) => m.text)).toEqual(['порушення', 'Питання'])
    expect(host.adminChats().map((m) => m.text)).toEqual(['Питання', 'Для Q'])
  })

  it('на повідомлення ведучого діє той самий захист від флуду', () => {
    const { host, leader } = setup()
    for (let i = 0; i < 6; i++) host.handle(leader, { t: 'chat', to: 'all', text: String(i) })
    expect(leader.errors).toEqual(['Забагато повідомлень, зачекайте кілька секунд'])
  })
})

describe('газети й стабільність', () => {
  it('писати можуть глава й міністр культури, лише у фазі ХІД', () => {
    const { host, leader, head, culture, marshal, watcher } = setup()
    paper(head, host)
    host.start()
    paper(marshal, host)
    paper(leader, host)
    paper(watcher, host)
    expect(head.errors).toEqual(['Гру ще не розпочато'])
    expect(marshal.errors).toEqual(['Ваша роль цього не дозволяє'])
    expect(leader.errors).toEqual(['У вас немає держави'])
    expect(watcher.errors).toEqual(['Глядач не може цього робити'])
    paper(culture, host)
    expect(head.view.press?.mine).toEqual({ title: 'Новини', text: 'Ми сильні', author: 'Кіра' })
    host.handle(head, { t: 'paper', withdraw: true })
    expect(culture.view.press?.mine).toBeUndefined()
    host.forceResolve()
    host.forceResolve()
    paper(head, host)
    expect(head.errors.at(-1)).toBe('Зараз фаза form')
  })

  it('чернетку й оцінку не бачить ніхто чужий', () => {
    const { host, leader, head, q, watcher } = setup()
    host.start()
    paper(head, host, 'Секрет', 'Таємний текст')
    host.reviewPaper('P', { points: 9, note: 'нотатка ведучого' })
    expect(host.adminOrders().press?.drafts[0]?.verdict).toEqual({ points: 9, note: 'нотатка ведучого' })
    expect(JSON.stringify(head.msgs)).not.toContain('нотатка ведучого')
    for (const c of [q, watcher, leader]) {
      expect(JSON.stringify(c.msgs)).not.toContain('Таємний текст')
      expect(c.view.press?.mine).toBeUndefined()
    }
    expect(q.view.press).toEqual({ decay: 5, stability: { P: 50, Q: 50 } })
    expect(leader.view.press).toEqual({ decay: 5, stability: { P: 50, Q: 50 } })
    expect(watcher.view.press).toBeUndefined()
    expect(() => host.reviewPaper('Q', null)).toThrow('Газети немає')
  })

  it('з розрахунком ХОДУ газети виходять, а стабільність держав із людьми міняється', () => {
    const { host, leader, head, q, watcher } = setup()
    host.setBot('R')
    host.start()
    paper(head, host)
    host.reviewPaper('P', { points: 8 })
    host.forceResolve()
    expect(host.viewFor({ id: 'z', name: 'z', token: 'z', power: null, conn: null }).press?.stability).toEqual({ P: 53, Q: 45 })
    expect(host.snapshot().press?.stability['R']).toBe(50)
    const out = { turn: 1, power: 'P', title: 'Новини', text: 'Ми сильні', author: 'Петро', verdict: { points: 8 } }
    for (const c of [leader, head, q]) expect(c.papers).toEqual([out])
    expect(q.paperMsgs.at(-1)?.reset).toBeUndefined()
    expect(q.view.log).toContain('Вийшли газети ходу 1: P')
    expect(q.view.press?.mine).toBeUndefined()
    expect('published' in (q.view.press ?? {})).toBe(false)
    expect(watcher.papers).toEqual([])
  })

  it('прихований текст отримують лише своя держава й ведучий', () => {
    const { host, leader, head, culture, q } = setup()
    host.start()
    paper(head, host, 'Секрет', 'Таємний текст')
    host.reviewPaper('P', { points: 2, hidden: true })
    host.forceResolve()
    for (const c of [leader, head, culture]) expect(c.papers[0]?.text).toBe('Таємний текст')
    expect(q.papers).toEqual([{ turn: 1, power: 'P', title: '', text: '', author: 'Петро', verdict: { points: 2, hidden: true } }])
    expect(JSON.stringify(q.msgs)).not.toContain('Таємний')
    expect(join(host, 'Пізній').papers[0]?.text).toBe('')
  })

  it('фото видно своїй державі до друку, усім після нього, а в прихованій газеті лише своїм і ведучому', () => {
    const { host, leader, head, culture, q } = setup()
    host.start()
    host.handle(head, { t: 'paper', title: 'Новини', text: 'Ми сильні', photo: 'trench' })
    expect(culture.view.press?.mine?.photo).toBe('trench')
    expect(host.adminOrders().press?.drafts[0]?.photo).toBe('trench')
    expect(JSON.stringify(q.msgs)).not.toContain('trench')
    host.reviewPaper('P', { points: 5 })
    host.handle(head, { t: 'paper', title: 'Новини', text: 'Ми сильні', photo: 'newsboys' })
    expect(host.adminOrders().press?.drafts[0]?.verdict).toBeUndefined()
    host.forceResolve()
    expect(q.papers[0]?.photo).toBe('newsboys')
    host.rollback(1, 'move')
    host.reviewPaper('P', { points: 0, hidden: true })
    host.forceResolve()
    for (const c of [leader, head, culture]) expect(c.papers.at(-1)?.photo).toBe('newsboys')
    expect(q.papers).toHaveLength(1)
    expect(q.papers[0]).not.toHaveProperty('photo')
  })

  it('історія при вході йде пачками по 10 з reset, навіть порожня', () => {
    const { host, q } = setup()
    expect(q.paperMsgs).toEqual([{ t: 'papers', papers: [], reset: true }])
    const inner = host as unknown as { press: { published: Paper[] } }
    inner.press.published = Array.from({ length: 23 }, (_, i) => ({ turn: i + 1, power: 'P', title: 't', text: 'x', author: 'a' }))
    const late = join(host, 'Пізній')
    expect(late.paperMsgs.map((m) => [m.papers.length, m.reset])).toEqual([[10, true], [10, undefined], [3, undefined]])
    expect(late.papers).toHaveLength(23)
  })

  it('пересаджений гравець отримує історію знову вже зі своїм доступом', () => {
    const { host, head, q } = setup()
    host.start()
    paper(head, host, 'Секрет', 'Таємний текст')
    host.reviewPaper('P', { points: 0, hidden: true })
    host.forceResolve()
    host.setSeat(q.view.you, 'P', 'citizen')
    expect(q.papers.map((p) => p.text)).toEqual(['Таємний текст'])
    host.setSeat(q.view.you, null)
    expect(q.papers.map((p) => p.text)).toEqual([''])
  })

  it('глядач отримує газети й стабільність лише після кінця гри', () => {
    const { host, head, q, watcher } = setup()
    host.start()
    paper(head, host)
    host.forceResolve()
    // лише порожня історія при вході до старту
    expect(watcher.paperMsgs).toHaveLength(1)
    expect(watcher.papers).toEqual([])
    expect(watcher.view.press).toBeUndefined()
    host.handle(head, { t: 'draw', vote: true })
    host.handle(q, { t: 'draw', vote: true })
    expect(host.state.drawn).toBe(true)
    expect(watcher.papers).toHaveLength(1)
    expect(watcher.view.press).toEqual({ decay: 5, stability: { P: 45, Q: 45 } })
    expect(join(host, 'Новий глядач', undefined, undefined, { spectate: true }).papers).toHaveLength(1)
  })

  it('ведучий міняє стабільність і її зменшення, а це пишеться в журнал', () => {
    const { host, head } = setup()
    host.setStability('P', 40, `  ${'а'.repeat(120)} `)
    expect(head.view.log.at(-1)).toBe(`Ведучий змінив стабільність P: 50 → 40 (${'а'.repeat(100)})`)
    host.setStability('P', 60)
    expect(head.view.log.at(-1)).toBe('Ведучий змінив стабільність P: 40 → 60')
    host.setDecay(0)
    expect(head.view.log.at(-1)).toBe('Стабільність щоходу зменшується на 0')
    expect(head.view.press).toEqual({ decay: 0, stability: { P: 60, Q: 50 } })
    expect(() => host.setStability('X', 1)).toThrow('Такої держави немає')
    expect(() => host.setStability('P', 101)).toThrow('Стабільність: ціле число від 0 до 100')
  })

  it('правка адміна не чіпає преси, а відкат повертає стабільність і чернетки', () => {
    const { host, head, q } = setup()
    host.start()
    paper(head, host)
    host.reviewPaper('P', { points: 10 })
    host.forceResolve()
    const before = host.snapshot().press
    host.adminEdit({ t: 'owner', province: 'x', owner: 'P' })
    expect(host.snapshot().press).toBe(before)
    host.rollback(1, 'move')
    expect(head.view.press).toMatchObject({ stability: { P: 50, Q: 50 }, mine: { title: 'Новини' } })
    expect(host.adminOrders().press?.drafts[0]?.verdict).toEqual({ points: 10 })
    expect(q.paperMsgs.at(-1)).toEqual({ t: 'papers', papers: [], reset: true })
    expect(q.papers).toEqual([])
  })

  it('стабільність не впливає на правила', () => {
    const { host } = setup()
    host.start()
    host.setStability('P', 0)
    host.forceResolve()
    expect(host.state.units.filter((u) => u.owner === 'P')).toHaveLength(1)
    expect(host.state.eliminated).toEqual([])
  })

  it('збереження й відновлення тримають режим, ведучого, пресу й чат', () => {
    const { host, leader, head } = setup()
    host.start()
    paper(head, host)
    host.forceResolve()
    host.handle(leader, { t: 'chat', to: 'P', text: 'Молодці' })
    paper(head, host, 'Друга', 'Чернетка')
    const save = JSON.parse(JSON.stringify(host.snapshot()))
    expect(save.led).toBe(true)
    const back = GameHost.restore(save, { map: testMap })
    expect(back.snapshot().press).toEqual(save.press)
    const again = join(back, 'Ведучий', undefined, undefined, { token: leader.token })
    expect(again.view.led).toBe(true)
    expect(again.view.players.find((p) => p.id === again.view.you)?.leader).toBe(true)
    expect(again.chat.map((m) => m.text)).toEqual(['Молодці'])
    expect(again.papers).toHaveLength(1)
    const petro = join(back, 'Петро', undefined, undefined, { token: head.token })
    expect(petro.view.press?.mine?.title).toBe('Друга')
    back.handle(petro, { t: 'orders', orders: [] })
    expect(back.state.turn).toBe(2)
  })
})
