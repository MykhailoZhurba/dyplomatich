import { describe, expect, it } from 'vitest'
import { createGame, voteDraw } from '../core'
import { testMap } from '../core/testkit'
import { botDrawVotes, syncDraw } from './draw'

const base = () => createGame(testMap)
/** P тримає p0 і p3 понад свої: лідер */
const pLeads = () => {
  const s = base()
  return { ...s, owners: { ...s.owners, p6: 'P' } }
}

describe('бот і нічия', () => {
  it('бот сам не пропонує: без голосу людини не голосує', () => {
    expect(botDrawVotes(testMap, base(), ['Q'], false)).toEqual([])
  })

  it('бот приєднується, коли людина проголосувала, і він не одноосібний лідер', () => {
    expect(botDrawVotes(testMap, pLeads(), ['Q'], true)).toEqual(['Q'])
  })

  it('одноосібний лідер не погоджується, при рівності на чолі погоджується', () => {
    expect(botDrawVotes(testMap, pLeads(), ['P'], true)).toEqual([])
    expect(botDrawVotes(testMap, base(), ['P', 'Q'], true)).toEqual(['P', 'Q'])
  })

  it('syncDraw: людина проголосувала, бот приєднався, гра завершена', () => {
    const s = syncDraw(testMap, voteDraw(testMap, pLeads(), 'P'), ['P', 'Q'], ['Q'])
    expect(s.drawn).toBe(true)
  })

  it('syncDraw: бот-лідер блокує нічию', () => {
    const s = syncDraw(testMap, voteDraw(testMap, pLeads(), 'Q'), ['P', 'Q'], ['P'])
    expect(s.winners).toEqual([])
    expect(s.drawVotes).toEqual(['Q'])
  })

  it('syncDraw: коли людина відкликала голос, бот теж забирає свій', () => {
    let s = syncDraw(testMap, voteDraw(testMap, pLeads(), 'P'), ['P', 'Q', 'R'], ['Q'])
    expect(s.drawVotes).toEqual(['P', 'Q'])
    s = syncDraw(testMap, { ...s, drawVotes: ['Q'] }, ['P', 'Q', 'R'], ['Q'])
    expect(s.drawVotes).toBeUndefined()
  })

  it('syncDraw: голос того, хто вже не тримає державу, відкидається', () => {
    const s = syncDraw(testMap, { ...base(), drawVotes: ['R'] }, ['P', 'Q'], [])
    expect(s.drawVotes).toBeUndefined()
  })
})
