import { describe, expect, it } from 'vitest'
import { parseClientMsg } from './protocol'
import { can, crewOf, isRole, powersWith, roleFree, roleOf } from './roles'

describe('права ролей', () => {
  it('глава держави може все, маршал лише військо, міністр закордонних справ лише дипломатію, решта нічого', () => {
    const rights = (role?: 'head' | 'marshal' | 'foreign' | 'culture' | 'citizen') => [can({ power: 'P', role }, 'army'), can({ power: 'P', role }, 'diplomacy')]
    expect(rights('head')).toEqual([true, true])
    expect(rights('marshal')).toEqual([true, false])
    expect(rights('foreign')).toEqual([false, true])
    expect(rights('culture')).toEqual([false, false])
    expect(rights('citizen')).toEqual([false, false])
    expect((['head', 'marshal', 'foreign', 'culture', 'citizen'] as const).filter((role) => can({ power: 'P', role }, 'press'))).toEqual(['head', 'culture'])
  })

  it('без ролі людина з державою вважається главою, а без держави ролі немає', () => {
    expect(roleOf({ power: 'P' })).toBe('head')
    expect(roleOf({ power: null, role: 'head' })).toBeNull()
    expect(can({ power: null, role: 'head' }, 'army')).toBe(false)
  })

  it('роль зайнята, якщо вона вже є в складі, крім жителя', () => {
    const crew = [{ power: 'P' }, { power: 'P', role: 'citizen' as const }]
    expect(roleFree(crew, 'head')).toBe(false)
    expect(roleFree(crew, 'marshal')).toBe(true)
    expect(roleFree(crew, 'citizen')).toBe(true)
  })

  it('склад іде від старшої ролі, а держави з правом не повторюються', () => {
    const seats = [{ power: 'P', role: 'citizen' as const }, { power: 'Q', role: 'foreign' as const }, { power: 'P', role: 'marshal' as const }, { power: 'P' }]
    expect(crewOf(seats, 'P').map(roleOf)).toEqual(['head', 'marshal', 'citizen'])
    expect(powersWith(seats, 'army')).toEqual(['P'])
    expect(powersWith(seats, 'diplomacy')).toEqual(['Q', 'P'])
  })

  it('повідомлення claim приймає лише відомі ролі', () => {
    expect(parseClientMsg({ t: 'claim', power: 'P', role: 'marshal' })).toEqual({ t: 'claim', power: 'P', role: 'marshal' })
    expect(parseClientMsg({ t: 'claim', power: 'P' })).toEqual({ t: 'claim', power: 'P' })
    expect(parseClientMsg({ t: 'claim', power: 'P', role: 'king' })).toBeNull()
    expect(isRole('toString')).toBe(false)
  })
})
