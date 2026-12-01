import { describe, expect, it } from 'vitest'
import type { Phase } from './types'

describe('core', () => {
  it('компілюється і тести запускаються', () => {
    const p: Phase = 'move'
    expect(p).toBe('move')
  })
})
