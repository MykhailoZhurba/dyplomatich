import { describe, expect, it } from 'vitest'
import { connectAdvice, parseHostText } from './client'

describe('кадри від хоста', () => {
  it('сміття не валить клієнт, а ігнорується', () => {
    expect(parseHostText('{зламано')).toBeNull()
    expect(parseHostText('null')).toBeNull()
    expect(parseHostText('42')).toBeNull()
    expect(parseHostText('{"t":"hack"}')).toBeNull()
    expect(parseHostText('{"t":"mapPart","id":"c-0123456789abcdef","i":5,"n":2,"data":"AAAA"}')).toBeNull()
    expect(parseHostText('{"t":"mapPart","id":"c-0123456789abcdef","i":1,"n":2,"data":"AAAA"}')).toMatchObject({ t: 'mapPart', i: 1 })
    expect(parseHostText('{"t":"welcome","playerId":"p1","token":"x"}')).toEqual({ t: 'welcome', playerId: 'p1', token: 'x' })
  })
})

describe('поради при невдалому підключенні', () => {
  const direct = { host: '203.0.113.7', port: 38250, password: '' }
  const err = (message: string, code?: string) => Object.assign(new Error(message), { code })

  it('відмова чи таймаут радять відкрити порт', () => {
    expect(connectAdvice(err('x', 'ECONNREFUSED'), direct)).toMatch(/порт 38250/)
    expect(connectAdvice(err('Opening handshake has timed out'), direct)).toMatch(/проброс порту/)
  })

  it('невідома адреса й інші помилки', () => {
    expect(connectAdvice(err('x', 'ENOTFOUND'), direct)).toMatch(/не знайдено/)
    expect(connectAdvice(err('boom'), direct)).toBe("Помилка з'єднання: boom")
  })

  it('для реле окрема порада', () => {
    const relay = { ...direct, relay: { url: 'wss://r.workers.dev', room: 'room12345' } }
    expect(connectAdvice(err('boom'), relay)).toMatch(/реле wss:\/\/r\.workers\.dev/)
  })
})
