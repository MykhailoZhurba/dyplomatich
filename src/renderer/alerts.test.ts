import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { alertEvents, eventText, getNotifyOs, getNotifySound, setNotifyOs, setNotifySound } from './alerts'
import { setLang } from './i18n'

const shown: string[] = []
const flashes: boolean[] = []
let focused = false

beforeEach(() => {
  shown.length = 0
  flashes.length = 0
  focused = false
  setNotifyOs(true)
  setNotifySound(false)
  vi.stubGlobal('document', { hasFocus: () => focused, documentElement: {} })
  vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => undefined })
  vi.stubGlobal('window', { attention: { flash: (on: boolean) => flashes.push(on) }, focus: () => undefined })
  class FakeNotification {
    static permission = 'granted'
    onclick: (() => void) | null = null
    constructor(title: string, o: { body: string }) {
      shown.push(`${title}|${o.body}`)
    }
  }
  vi.stubGlobal('Notification', FakeNotification)
})

afterEach(() => {
  vi.unstubAllGlobals()
  setLang('uk')
})

describe('тексти сповіщень', () => {
  it('є для кожної події, українською й англійською', () => {
    const name = (p: string) => `[${p}]`
    expect(eventText({ kind: 'phase', turn: 4, phase: 'move' }, name).body).toBe('Хід 4: час віддати накази.')
    expect(eventText({ kind: 'chat', from: 'Q', text: 'привіт' }, name)).toEqual({ title: 'Приватне повідомлення від [Q]', body: 'привіт' })
    setLang('en')
    expect(eventText({ kind: 'last' }, name).body).toBe('Only you are left: everyone else has submitted.')
    expect(eventText({ kind: 'deadline' }, name).body).toContain('hour')
    expect(eventText({ kind: 'over' }, name).body).toBe('The game is over.')
    expect(eventText({ kind: 'phase', turn: 2, phase: 'retreat' }, name).body).toContain('retreat')
    expect(eventText({ kind: 'phase', turn: 2, phase: 'form' }, name).body).toContain('FORM')
  })
})

describe('показ сповіщень', () => {
  const ev = [{ kind: 'last' as const }]
  it('у фокусі нічого не показує і не мигає', () => {
    focused = true
    alertEvents(ev, (p) => p)
    expect(shown).toEqual([])
    expect(flashes).toEqual([])
  })

  it('без фокуса показує сповіщення й мигає значком', () => {
    alertEvents(ev, (p) => p)
    expect(shown).toHaveLength(1)
    expect(flashes).toEqual([true])
  })

  it('вимкнені сповіщення мовчать', () => {
    setNotifyOs(false)
    alertEvents(ev, (p) => p)
    expect(shown).toEqual([])
    expect(flashes).toEqual([])
    expect(getNotifyOs()).toBe(false)
  })

  it('звук вмикається окремо від сповіщень', () => {
    setNotifySound(true)
    expect(getNotifySound()).toBe(true)
    setNotifyOs(false)
    expect(getNotifySound()).toBe(true)
  })
})
