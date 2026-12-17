import { describe, expect, it } from 'vitest'
import { createGame } from '../core'
import type { PlayerView } from '../shared/protocol'
import { REPORT_DESCRIPTION_MAX, buildBugReport, reportFileName } from './bugReport'
import { demoMap } from './mapData'

const state = createGame(demoMap)

describe('звіт про помилку', () => {
  it('має поля, журнал обрізається до 50 рядків, опис до 4000 знаків', () => {
    const log = Array.from({ length: 80 }, (_, i) => `рядок ${i}`)
    const r = buildBugReport({ mode: 'local', mapId: 'demo', description: 'я'.repeat(5000), state, log, replay: [], orders: [], now: new Date('2026-12-15T10:00:00Z') })
    expect(r).toMatchObject({ kind: 'diplomatych-bug-report', v: 1, mode: 'local', mapId: 'demo', createdAt: '2026-12-15T10:00:00.000Z' })
    expect(r.appVersion).toMatch(/^\d+\.\d+\.\d+/)
    expect(r.log).toHaveLength(50)
    expect(r.log.at(-1)).toBe('рядок 79')
    expect(r.description).toHaveLength(REPORT_DESCRIPTION_MAX)
    expect(r.state).toBe(state)
  })

  it('ім’я файлу з датою й часом', () => {
    expect(reportFileName(new Date(2026, 11, 5, 9, 7))).toBe('diplomatych-report-2026-12-05-0907.json')
  })

  it('звіт гравця містить лише його власний вигляд, без чужих наказів, пароля й токенів', () => {
    const mine = { type: 'hold' as const, unit: 'u1' }
    const view: PlayerView = {
      you: 'p1', mapId: 'demo', yourPower: 'P', players: [{ id: 'p1', name: 'Піт', power: 'P', connected: true }], started: true, bots: [],
      state, submitted: ['Q'], myOrders: [mine], myBetray: [], myRetreats: [], myForm: null, log: ['a']
    }
    const r = buildBugReport({ mode: 'player', mapId: 'demo', description: '', state: view.state, log: view.log, replay: [], orders: [mine], view })
    const json = JSON.stringify(r)
    expect(r.view).not.toHaveProperty('state')
    expect(r.view).not.toHaveProperty('log')
    expect(r.orders).toEqual([mine])
    expect(json).not.toMatch(/token|password|chat/i)
    expect(json).not.toContain('"unit":"u2"')
  })

  it('одиночна гра: solo і recentOrders потрапляють у звіт, без них поля відсутні', () => {
    const recentOrders = [{ turn: 1, orders: [{ type: 'hold' as const, unit: 'u1' }] }]
    const r = buildBugReport({ mode: 'solo', mapId: 'demo', description: '', state, log: [], replay: [], solo: { human: 'P', botLevel: 'easy' }, recentOrders })
    expect(r.solo).toEqual({ human: 'P', botLevel: 'easy' })
    expect(r.recentOrders).toEqual(recentOrders)
    const plain = buildBugReport({ mode: 'local', mapId: 'demo', description: '', state, log: [], replay: [] })
    expect(plain).not.toHaveProperty('solo')
    expect(plain).not.toHaveProperty('recentOrders')
  })
})
