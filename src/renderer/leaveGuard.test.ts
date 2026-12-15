import { describe, expect, it, vi } from 'vitest'
import { leaveWithConfirm } from './leaveGuard'

describe('leaveWithConfirm', () => {
  it('keeps an active match open when the player cancels', () => {
    const leave = vi.fn()
    leaveWithConfirm(true, () => false, leave)
    expect(leave).not.toHaveBeenCalled()
  })

  it('returns to the menu when the player confirms', () => {
    const leave = vi.fn()
    leaveWithConfirm(true, () => true, leave)
    expect(leave).toHaveBeenCalledOnce()
  })

  it('leaves without asking when no match is active', () => {
    const confirm = vi.fn(() => false)
    const leave = vi.fn()
    leaveWithConfirm(false, confirm, leave)
    expect(confirm).not.toHaveBeenCalled()
    expect(leave).toHaveBeenCalledOnce()
  })
})
