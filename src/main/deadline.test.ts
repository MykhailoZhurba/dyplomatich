import { describe, expect, it } from 'vitest'
import { DeadlineClock, MAX_DEADLINE_MS, type Timers } from './deadline'

/** Годинник і таймери, якими керує тест */
function fake() {
  let time = 1_000_000
  let seq = 0
  const pending = new Map<number, { at: number; fn: () => void }>()
  const timers: Timers = {
    set: (fn, ms) => {
      pending.set(++seq, { at: time + ms, fn })
      return seq
    },
    clear: (h) => void pending.delete(h as number)
  }
  const advance = (ms: number) => {
    time += ms
    for (const [id, p] of [...pending]) {
      if (p.at <= time) {
        pending.delete(id)
        p.fn()
      }
    }
  }
  const fired: number[] = []
  const clock = new DeadlineClock({ now: () => time, onExpire: () => fired.push(time), timers })
  return { clock, advance, fired, pending, now: () => time }
}

describe('дедлайн фази', () => {
  it('ставиться, віддається й скидається', () => {
    const { clock, now } = fake()
    expect(clock.deadline).toBeNull()
    clock.set('1:move', now() + 5000, false, false)
    expect(clock.deadline).toEqual({ at: now() + 5000, auto: false })
    clock.clear()
    expect(clock.deadline).toBeNull()
  })

  it('відхиляє минуле, нескінченне й надто далеке', () => {
    const { clock, now } = fake()
    expect(() => clock.set('1:move', now() - 1, false, false)).toThrow()
    expect(() => clock.set('1:move', now(), false, false)).toThrow()
    expect(() => clock.set('1:move', Number.NaN, false, false)).toThrow()
    expect(() => clock.set('1:move', now() + MAX_DEADLINE_MS + 1, false, false)).toThrow()
    expect(clock.deadline).toBeNull()
  })

  it('з автозрахунком викликає onExpire рівно коли час вийшов', () => {
    const { clock, advance, fired, now } = fake()
    clock.set('1:move', now() + 5000, true, false)
    advance(4999)
    expect(fired).toEqual([])
    advance(1)
    expect(fired).toHaveLength(1)
  })

  it('без автозрахунку таймера немає, дедлайн лишається після часу', () => {
    const { clock, advance, fired, pending, now } = fake()
    clock.set('1:move', now() + 5000, false, false)
    expect(pending.size).toBe(0)
    advance(10_000)
    expect(fired).toEqual([])
    expect(clock.deadline).not.toBeNull()
  })

  it('скидання гасить таймер', () => {
    const { clock, advance, fired, now } = fake()
    clock.set('1:move', now() + 5000, true, false)
    clock.clear()
    advance(10_000)
    expect(fired).toEqual([])
  })

  it('нова фаза без повтору скидає дедлайн, та сама фаза його лишає', () => {
    const { clock, advance, fired, now } = fake()
    clock.set('1:move', now() + 5000, true, false)
    clock.sync('1:move', false)
    expect(clock.deadline).not.toBeNull()
    clock.sync('1:retreat', false)
    expect(clock.deadline).toBeNull()
    advance(10_000)
    expect(fired).toEqual([])
  })

  it('з повтором нова фаза дістає той самий інтервал від поточного часу', () => {
    const { clock, advance, fired, now } = fake()
    clock.set('1:move', now() + 5000, true, true)
    advance(2000)
    clock.sync('1:form', false)
    expect(clock.deadline).toEqual({ at: now() + 5000, auto: true })
    advance(4999)
    expect(fired).toEqual([])
    advance(1)
    expect(fired).toHaveLength(1)
  })

  it('кінець гри скидає навіть повторюваний дедлайн', () => {
    const { clock, now } = fake()
    clock.set('1:move', now() + 5000, true, true)
    clock.sync('1:form', true)
    expect(clock.deadline).toBeNull()
  })

  it('save і restore зберігають дедлайн і повтор', () => {
    const a = fake()
    a.clock.set('3:move', a.now() + 8000, true, true)
    const saved = JSON.parse(JSON.stringify(a.clock.save()))
    const b = fake()
    b.clock.restore('3:move', { ...saved, at: b.now() + 8000 })
    expect(b.clock.save()).toEqual({ at: b.now() + 8000, auto: true, repeatMs: 8000 })
    b.advance(8000)
    expect(b.fired).toHaveLength(1)
  })

  it('минулий дедлайн після відновлення лишається, але без автозрахунку', () => {
    const { clock, advance, fired, now } = fake()
    clock.restore('3:move', { at: now() - 1000, auto: true })
    expect(clock.deadline).toEqual({ at: now() - 1000, auto: false })
    advance(10_000)
    expect(fired).toEqual([])
  })

  it('відновлення без дедлайну чисте', () => {
    const { clock } = fake()
    clock.restore('3:move', undefined)
    expect(clock.deadline).toBeNull()
  })

  it('stop гасить таймер', () => {
    const { clock, advance, fired, now } = fake()
    clock.set('1:move', now() + 5000, true, false)
    clock.stop()
    advance(10_000)
    expect(fired).toEqual([])
  })

  it('дуже далекий дедлайн чекає кроками й спрацьовує вчасно', () => {
    const { clock, advance, fired, now } = fake()
    const span = MAX_DEADLINE_MS - 1
    clock.set('1:move', now() + span, true, false)
    advance(2 ** 31 - 1)
    expect(fired).toEqual([])
    advance(span - (2 ** 31 - 1))
    expect(fired).toHaveLength(1)
  })
})
