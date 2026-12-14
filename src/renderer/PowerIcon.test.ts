import { describe, expect, it } from 'vitest'
import { inkFor, initials } from './PowerIcon'

describe('монограма держави', () => {
  it('бере перші літери до двох слів, дефіс теж ділить', () => {
    expect(initials('Велика Британія')).toBe('ВБ')
    expect(initials('Австро-Угорщина')).toBe('АУ')
    expect(initials('Франція')).toBe('Ф')
    expect(initials('Ottoman Empire')).toBe('OE')
  })
  it('світлий колір отримує темні літери, темний світлі', () => {
    expect(inkFor('#e0b23a')).toBe('#141414')
    expect(inkFor('#3f6fd0')).toBe('#ffffff')
  })
})
