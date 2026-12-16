import { describe, expect, it } from 'vitest'
import { deadlineFromForm } from './deadlineForm'

const NOW = new Date('2026-12-16T10:00:00').getTime()

describe('deadlineFromForm', () => {
  it('«через N годин» додає години до поточного часу, кома теж працює', () => {
    expect(deadlineFromForm('in', '24', '', NOW)).toBe(NOW + 24 * 3600_000)
    expect(deadlineFromForm('in', '1,5', '', NOW)).toBe(NOW + 90 * 60_000)
  })

  it('«до дати» читає локальний час поля', () => {
    expect(deadlineFromForm('at', '', '2026-12-17T10:00', NOW)).toBe(NOW + 24 * 3600_000)
  })

  it('порожній, некоректний, минулий і задалекий ввід відхиляє', () => {
    expect(deadlineFromForm('in', '', '', NOW)).toBeNull()
    expect(deadlineFromForm('in', 'abc', '', NOW)).toBeNull()
    expect(deadlineFromForm('in', '0', '', NOW)).toBeNull()
    expect(deadlineFromForm('in', '-2', '', NOW)).toBeNull()
    expect(deadlineFromForm('in', '721', '', NOW)).toBeNull()
    expect(deadlineFromForm('at', '', '', NOW)).toBeNull()
    expect(deadlineFromForm('at', '', '2026-12-15T10:00', NOW)).toBeNull()
  })
})
