import { describe, expect, it } from 'vitest'
import type { Order } from '../core'
import { stateWith, testMap, type U } from '../core/testkit'
import { hotkeyAction, isTypingTarget, nextUnitWithoutOrder, runHotkey, tabIsOurs, type HotkeyContext } from './hotkeys'

describe('гарячі клавіші за фізичною клавішею', () => {
  it('літери наказів відповідають кодам клавіш, тож працюють в українській розкладці', () => {
    expect(hotkeyAction({ code: 'KeyM' })).toEqual({ type: 'order', kind: 'move' })
    expect(hotkeyAction({ code: 'KeyR' })).toEqual({ type: 'order', kind: 'relocate' })
    expect(hotkeyAction({ code: 'KeyS' })).toEqual({ type: 'order', kind: 'supportMove' })
    expect(hotkeyAction({ code: 'KeyD' })).toEqual({ type: 'order', kind: 'supportHold' })
    expect(hotkeyAction({ code: 'KeyH' })).toEqual({ type: 'order', kind: 'hold' })
    expect(hotkeyAction({ code: 'KeyC' })).toEqual({ type: 'order', kind: 'convoy' })
  })

  it('Tab, Shift+Tab, Esc і Ctrl+Enter', () => {
    expect(hotkeyAction({ code: 'Tab' })).toEqual({ type: 'nextUnit' })
    expect(hotkeyAction({ code: 'Tab', shift: true })).toEqual({ type: 'prevUnit' })
    expect(hotkeyAction({ code: 'Escape' })).toEqual({ type: 'cancel' })
    expect(hotkeyAction({ code: 'Enter', ctrl: true })).toEqual({ type: 'submit' })
    expect(hotkeyAction({ code: 'NumpadEnter', meta: true })).toEqual({ type: 'submit' })
  })

  it('звичайний Enter, інші клавіші й комбінації з Ctrl, Alt, Shift не гарячі', () => {
    expect(hotkeyAction({ code: 'Enter' })).toBeNull()
    expect(hotkeyAction({ code: 'KeyA' })).toBeNull()
    expect(hotkeyAction({ code: 'KeyM', ctrl: true })).toBeNull()
    expect(hotkeyAction({ code: 'KeyM', alt: true })).toBeNull()
    expect(hotkeyAction({ code: 'KeyM', shift: true })).toBeNull()
  })

  it('у полях вводу гарячі клавіші вимкнені', () => {
    expect(isTypingTarget({ tagName: 'INPUT' })).toBe(true)
    expect(isTypingTarget({ tagName: 'textarea' })).toBe(true)
    expect(isTypingTarget({ tagName: 'SELECT' })).toBe(true)
    expect(isTypingTarget({ tagName: 'DIV', isContentEditable: true })).toBe(true)
    expect(isTypingTarget({ tagName: 'BUTTON' })).toBe(false)
    expect(isTypingTarget(null)).toBe(false)
  })

  it('Tab наш лише на порожньому фокусі чи на самій карті', () => {
    expect(tabIsOurs({ tagName: 'BODY' })).toBe(true)
    expect(tabIsOurs({ tagName: 'svg' })).toBe(true)
    expect(tabIsOurs({ tagName: 'BUTTON' })).toBe(false)
    expect(tabIsOurs({ tagName: 'g' })).toBe(false)
  })
})

const units: U[] = [['a', 'P', 'army', 'p1'], ['b', 'P', 'army', 'p2'], ['c', 'P', 'army', 'p3']]
const state = stateWith(units)
const hold = (unit: string): Order => ({ type: 'hold', unit })

describe('обхід юнітів без наказу', () => {
  it('Tab іде по колу лише через юніти без наказу', () => {
    const drafts = { b: hold('b') }
    expect(nextUnitWithoutOrder(state.units, drafts, null, 1)).toBe('a')
    expect(nextUnitWithoutOrder(state.units, drafts, 'a', 1)).toBe('c')
    expect(nextUnitWithoutOrder(state.units, drafts, 'c', 1)).toBe('a')
    expect(nextUnitWithoutOrder(state.units, drafts, 'a', -1)).toBe('c')
    expect(nextUnitWithoutOrder(state.units, drafts, null, -1)).toBe('c')
  })

  it('юніт без наказу, який вибрано зараз, не рахується «наступним» собі, а коли інших нема, null', () => {
    const drafts = { a: hold('a'), b: hold('b') }
    expect(nextUnitWithoutOrder(state.units, drafts, 'c', 1)).toBeNull()
    expect(nextUnitWithoutOrder(state.units, { a: hold('a'), b: hold('b'), c: hold('c') }, null, 1)).toBeNull()
  })

  it('після вибору юніта з наказом обхід починається з наступного за ним', () => {
    const drafts = { b: hold('b') }
    expect(nextUnitWithoutOrder(state.units, drafts, 'b', 1)).toBe('c')
    expect(nextUnitWithoutOrder(state.units, drafts, 'b', -1)).toBe('a')
  })
})

describe('дії гарячих клавіш над чернетками', () => {
  const ctx = (patch: Partial<HotkeyContext> = {}): HotkeyContext => ({ map: testMap, units: state.units, mine: state.units, drafts: {}, selected: 'a', ...patch })

  it('M ставить мув у першу допустиму ціль, H стоїть', () => {
    const r = runHotkey({ type: 'order', kind: 'move' }, ctx())
    expect(r?.drafts?.['a']).toMatchObject({ type: 'move', unit: 'a' })
    expect(runHotkey({ type: 'order', kind: 'hold' }, ctx({ drafts: { a: { type: 'move', unit: 'a', to: 'p0' } } }))?.drafts?.['a']).toEqual(hold('a'))
  })

  it('S вмикає режим вибору підтримуваного, Esc його скасовує, другий Esc знімає вибір', () => {
    const s = runHotkey({ type: 'order', kind: 'supportMove' }, ctx())
    expect(s?.drafts?.['a']).toEqual({ type: 'supportMove', unit: 'a', target: '' })
    const first = runHotkey({ type: 'cancel' }, ctx({ drafts: s!.drafts! }))
    expect(first?.drafts?.['a']).toEqual(hold('a'))
    expect(runHotkey({ type: 'cancel' }, ctx({ drafts: first!.drafts! }))).toEqual({ selected: null })
  })

  it('D дає сапхолд, R і C не діють, коли їх нема куди чи нема кому', () => {
    expect(runHotkey({ type: 'order', kind: 'supportHold' }, ctx())?.drafts?.['a']).toMatchObject({ type: 'supportHold', target: 'b' })
    expect(runHotkey({ type: 'order', kind: 'convoy' }, ctx())).toBeNull() // армія не конвоює
    // переміщення нікуди: сусіди зайняті своїми юнітами, які стоять
    const crowded = [...state.units, ...['p0', 'p6'].map((at, i): (typeof state.units)[number] => ({ id: `z${i}`, owner: 'P', type: 'army', at, name: 'z' }))]
    expect(runHotkey({ type: 'order', kind: 'relocate' }, ctx({ units: crowded, mine: crowded }))).toBeNull()
  })

  it('без вибраного юніта клавіші наказів і Esc нічого не роблять', () => {
    expect(runHotkey({ type: 'order', kind: 'move' }, ctx({ selected: null }))).toBeNull()
    expect(runHotkey({ type: 'cancel' }, ctx({ selected: null }))).toBeNull()
  })

  it('Tab вибирає юніт без наказу', () => {
    expect(runHotkey({ type: 'nextUnit' }, ctx({ selected: null, drafts: { a: hold('a') } }))).toEqual({ selected: 'b' })
  })

  it('C для флоту в морі дає конвой армії, що йде морем', () => {
    const fleetUnits = stateWith([['f', 'P', 'fleet', 'sA'], ['a', 'P', 'army', 'p1']]).units
    const r = runHotkey({ type: 'order', kind: 'convoy' }, { map: testMap, units: fleetUnits, mine: fleetUnits, drafts: { a: { type: 'move', unit: 'a', to: 'p3' } }, selected: 'f' })
    expect(r?.drafts?.['f']).toEqual({ type: 'convoy', unit: 'f', army: 'a', to: 'p3' })
  })
})
